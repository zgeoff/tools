#!/usr/bin/env bash
# Attaches the files that a test-stage job built, with their SHA256SUMS, to the GitHub release whose
# tag points at the run's commit. It installs nothing and runs no code from the files: it checks the
# list against the SHA-256 that the building job output, checks every file against the list, uploads
# each file the release lacks and then SHA256SUMS, and replaces none. A rerun finishes what an
# earlier attempt left. An asset the release holds with other content fails the script, and
# SHA256SUMS is then never uploaded, so the release never lists files it does not hold.
# Usage: attach-release-assets.sh
# Env: ASSETS, the folder that holds the files and their SHA256SUMS;
#      SUMS_SHA256, the SHA-256 that the building job computed for SHA256SUMS;
#      TAG_MATCH, a shell glob that a release tag must match (default v*);
#      REPOSITORY, the owner/name of the repository that holds the release;
#      SHA, the commit this run built;
#      GH_TOKEN, a token that reads the repository's tags and writes its releases;
#      GITHUB_OUTPUT, where the tag and version go (optional): both empty when no release matched.
set -euo pipefail

missing=()

for variable in ASSETS SUMS_SHA256 REPOSITORY SHA; do
  [ -n "${!variable:-}" ] || missing+=("$variable")
done

if [ "${#missing[@]}" -gt 0 ]; then
  echo "::error::${missing[*]} must be set"
  exit 1
fi

sums="$ASSETS/SHA256SUMS"

if [ ! -f "$sums" ]; then
  echo "::error::$ASSETS holds no SHA256SUMS"
  exit 1
fi

if [ "$(sha256sum "$sums" | cut -d' ' -f1)" != "$SUMS_SHA256" ]; then
  echo "::error::the SHA-256 of SHA256SUMS is not $SUMS_SHA256, the one that the building job output"
  exit 1
fi

# Bash drops a NUL byte as it reads a row, and sha256sum stops the name at one, but the attestation
# keeps it in the subject's name, so a NUL would let the two disagree on the file a row names.
if [ "$(tr -d '\000' < "$sums" | wc -c)" -ne "$(wc -c < "$sums")" ]; then
  echo "::error::SHA256SUMS holds a NUL byte"
  exit 1
fi

# The listed names, in list order. Each row is a SHA-256, two spaces and a name of letters, digits,
# ".", "_" and "-" that starts and ends with a letter or a digit: GitHub renames an asset whose name
# holds anything else, or starts or ends with a period, and then the release would not hold the file
# that SHA256SUMS lists. The script reads the rows itself, so it checks the files against the same
# names that it uploads.
row_pattern='^[0-9a-f]{64}  ([A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?)$'
names=()

# The last row may lack its newline: sha256sum reads it, so this loop does too.
while IFS= read -r line || [ -n "$line" ]; do
  if [[ ! $line =~ $row_pattern ]]; then
    echo "::error::SHA256SUMS holds the row ${line@Q}, which is not a SHA-256, two spaces and a file name of letters, digits, \".\", \"_\" and \"-\" that starts and ends with a letter or a digit"
    exit 1
  fi

  name=${BASH_REMATCH[1]}

  if [ "$name" = SHA256SUMS ]; then
    echo "::error::SHA256SUMS lists \"$name\", which no release asset can be"
    exit 1
  fi

  for listed in "${names[@]}"; do
    if [ "$listed" = "$name" ]; then
      echo "::error::SHA256SUMS lists $name twice"
      exit 1
    fi
  done

  names+=("$name")
done < "$sums"

if [ "${#names[@]}" -eq 0 ]; then
  echo "::error::SHA256SUMS lists no file"
  exit 1
fi

if ! (cd "$ASSETS" && sha256sum --check --strict --quiet SHA256SUMS > /dev/null 2>&1); then
  echo "::error::a file in $ASSETS is missing or fails its SHA-256 in SHA256SUMS"
  exit 1
fi

# dotglob makes the glob see names that start with a dot, such as "..hidden", and never "." or "..".
shopt -s dotglob nullglob

for file in "$ASSETS"/*; do
  base=$(basename "$file")
  [ "$base" != SHA256SUMS ] || continue

  listed=false

  for name in "${names[@]}"; do
    [ "$name" != "$base" ] || listed=true
  done

  if [ "$listed" != true ]; then
    echo "::error::$base is in $ASSETS but SHA256SUMS does not list it"
    exit 1
  fi
done

shopt -u dotglob nullglob

# An attached file must come from a commit that its release holds, and a later run's files hold
# later commits, so a run attaches only to a release whose tag points at the run's commit.
# shellcheck disable=SC2016 # the $owner, $name and $endCursor are GraphQL variables, not shell
query='query($owner:String!,$name:String!,$endCursor:String){repository(owner:$owner,name:$name){refs(refPrefix:"refs/tags/",first:100,after:$endCursor){nodes{name target{oid ... on Tag{target{oid ... on Tag{target{oid ... on Tag{target{oid}}}}}}}} pageInfo{hasNextPage endCursor}}}}'

tags=$(gh api graphql --paginate -f owner="${REPOSITORY%%/*}" -f name="${REPOSITORY#*/}" -f query="$query" 2> /dev/null |
  jq -r -s --arg sha "$SHA" \
    '[.[].data.repository.refs.nodes | if type == "array" then .[] else error("nodes") end
      | select(any([.target | recurse(.target?; . != null) | .oid][]; . == $sha)) | .name
      | if type == "string" then . else error("name") end] | .[]' 2> /dev/null) || {
  echo "::error::reading the tags of $REPOSITORY failed"
  exit 1
}

pattern=${TAG_MATCH:-v*}
matching=()

while IFS= read -r candidate; do
  # shellcheck disable=SC2053 # the unquoted pattern is the glob on purpose
  if [ -n "$candidate" ] && [[ $candidate == $pattern ]]; then
    matching+=("$candidate")
  fi
done <<< "$tags"

if [ "${#matching[@]}" -eq 0 ]; then
  # No release is at this commit, which is the common case. The newest release must still hold
  # its files: when a later run made its tag, no run ever attaches them, and that release fails
  # every run until the next release ships. Pushes queue whole main runs, so the run that made the
  # newest release has finished its upload before this run starts.
  newest=$(gh release list --repo "$REPOSITORY" --limit 1000 --exclude-drafts --json tagName --jq '.[].tagName' 2> /dev/null) || {
    echo "::error::listing the releases of $REPOSITORY failed"
    exit 1
  }

  newest_tag=""

  while IFS= read -r candidate; do
    # shellcheck disable=SC2053 # the unquoted pattern is the glob on purpose
    if [ -n "$candidate" ] && [[ $candidate == $pattern ]]; then
      newest_tag=$candidate
      break
    fi
  done <<< "$newest"

  if [[ $newest_tag == -* ]]; then
    echo "::error::the tag $newest_tag starts with \"-\", which gh reads as a flag"
    exit 1
  fi

  if [ -n "$newest_tag" ]; then
    # An upload that GitHub cut off leaves an asset in the "starter" state, which holds no file.
    held=$(gh release view "$newest_tag" --repo "$REPOSITORY" --json assets --jq 'any(.assets[]; .name == "SHA256SUMS" and .state == "uploaded")' 2> /dev/null) || {
      echo "::error::reading the release $newest_tag of $REPOSITORY failed"
      exit 1
    }

    if [ "$held" != true ]; then
      echo "::error::the newest release, $newest_tag, has no SHA256SUMS, so no run finished attaching its files. Ship the next release to fix it."
      exit 1
    fi
  fi

  echo "no release tag matching $pattern points at ${SHA:0:7}; nothing to attach"

  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    {
      echo "tag="
      echo "version="
    } >> "$GITHUB_OUTPUT"
  fi

  exit 0
fi

if [ "${#matching[@]}" -gt 1 ]; then
  echo "::error::more than one release tag matching $pattern points at ${SHA:0:7}: ${matching[*]}"
  exit 1
fi

tag=${matching[0]}

# A tag that starts with "-" would read as a flag of gh.
if [[ $tag == -* ]]; then
  echo "::error::the tag $tag starts with \"-\", which gh reads as a flag"
  exit 1
fi

version_pattern='(^|[^0-9.])([0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.+-]+)?)$'

if [[ ! $tag =~ $version_pattern ]]; then
  echo "::error::the tag $tag ends in no MAJOR.MINOR.PATCH version"
  exit 1
fi

version=${BASH_REMATCH[2]}

release=$(gh release view "$tag" --repo "$REPOSITORY" --json assets 2> /dev/null) || {
  echo "::error::reading the release $tag of $REPOSITORY failed"
  exit 1
}

failed=0

# Uploads one file, unless the release holds it already; the release's copy is never replaced.
attach() {
  local name=$1
  local digest held

  digest=$(sha256sum "$ASSETS/$name" | cut -d' ' -f1)

  if ! held=$(jq -er --arg name "$name" \
    '[.assets[] | select(.name == $name)] | if length == 0 then "none" else (.[0].digest // "unknown") end' \
    <<< "$release"); then
    echo "::error::the release $tag lists its assets in no form this script reads"
    failed=1
    return
  fi

  if [ "$held" = none ]; then
    if ! (cd "$ASSETS" && gh release upload "$tag" "./$name" --repo "$REPOSITORY"); then
      echo "::error::uploading $name to $tag failed"
      failed=1
    fi
  elif [ "$held" = "sha256:$digest" ]; then
    echo "skipping $name: the release holds it already"
  else
    echo "::error::the release $tag already holds a different $name, and this job replaces none"
    failed=1
  fi
}

for name in "${names[@]}"; do
  attach "$name"
done

if [ "$failed" -eq 1 ]; then
  echo "::error::not uploading SHA256SUMS, since the release lacks a file it lists"
else
  attach SHA256SUMS
fi

if [ "$failed" -ne 0 ]; then
  exit 1
fi

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "tag=$tag"
    echo "version=$version"
  } >> "$GITHUB_OUTPUT"
fi
