#!/usr/bin/env bash
# Checks sync/manifest.json against the rules the repo-sync workflow assumes:
# unique entry names, a source file for every item, the repo-sync marker on
# every source whose target is a workflow, a string `build` when present, a
# `scripts` field that matches the package.json scripts the build writes, an
# `except` that lists owner/repo names, no link to an excepted file outside a
# block that needs it, a `repo` that names zgeoff/tools, no key the repo-sync
# scripts do not read, a `needs` that lists entry names,
# a manifest the repo-sync scripts can parse, no link from a Markdown source to
# another entry's file unless that entry reaches every repo or the linking
# entry needs it, every package a code source imports
# listed in its entry's `packages`, every relative import of a code source
# delivered by the same entry, and this repo's own .claude/skill-gate.json
# holding every ignore entry and gate of the source that targets that path.
#
# Earlier manifests took files from zgeoff/skills, and repo-sync still parses
# that `repo` to remove their retired copies, but copies no file from it.
# Usage: check-sync-manifest.sh [manifest]
set -euo pipefail

manifest="${1:-sync/manifest.json}"
marker='repo-sync delivers this file from zgeoff/tools'
errors=0

report() {
  echo "check-sync-manifest: $1" >&2
  errors=1
}

# A loop fed by a process substitution ignores the exit status of the jq that
# feeds it, so a manifest that breaks those queries would pass unchecked.
if ! jq -e 'type == "array" and all(.[]; type == "object" and (.name | type) == "string"
  and (.files | type) == "array"
  and all(.files[]; type == "object" and (.source | type) == "string" and (.target | type) == "string"))' \
  "$manifest" > /dev/null; then
  report "$manifest is not a list of entries, each with a string name and a files list of string sources and targets"
  exit "$errors"
fi

duplicates=$(jq -r '[.[].name] | group_by(.) | map(select(length > 1) | .[0]) | .[]' "$manifest")

for name in $duplicates; do
  report "entry name '$name' appears more than once"
done

while IFS=$'\t' read -r name kind; do
  report "entry '$name' has a build of type $kind, not string"
done < <(jq -r '.[] | select(has("build") and (.build | type) != "string") | [.name, (.build | type)] | @tsv' "$manifest")

while IFS= read -r name; do
  report "entry '$name' has a scripts field that is not an object of strings"
done < <(jq -r '.[] | select(has("scripts"))
  | select((.scripts | type) != "object" or any(.scripts[]; type != "string")) | .name' "$manifest")

while IFS= read -r name; do
  report "entry '$name' has a needs field that is not a list of entry names"
done < <(jq -r '[.[].name] as $names | .[] | select(has("needs"))
  | select((.needs | type) != "array"
    or any(.needs[]; type != "string" or (. as $need | $names | index($need) | not))) | .name' "$manifest")

while IFS= read -r name; do
  report "entry '$name' has a packages field that is not a list of strings"
done < <(jq -r '.[] | select(has("packages"))
  | select((.packages | type) != "array" or any(.packages[]; type != "string")) | .name' "$manifest")

scripts_dir=$(dirname "$0")
staging=$(mktemp -d)
trap 'rm -rf "$staging"' EXIT

# A sync pull request's package.json change may hold only the script lines the
# entry declares, so each build runs on an empty package.json, and the scripts
# it writes there must match the entry's scripts field key for key.
while IFS= read -r name; do
  workdir=$(mktemp -d "$staging/build-XXXXXX")
  echo '{}' > "$workdir/package.json"
  build=$(jq -r --arg name "$name" '.[] | select(.name == $name) | .build // ""' "$manifest")

  if ! problem=$(cd "$workdir" && bash -euo pipefail -c "$build" 2>&1); then
    report "entry '$name' has a build that fails on an empty package.json: $problem"
    continue
  fi

  written='{}'
  if [ -f "$workdir/package.json" ] && ! written=$(jq -ce 'if has("scripts") then .scripts else {} end
    | select(type == "object" and all(.[]; type == "string"))' "$workdir/package.json" 2> /dev/null); then
    report "entry '$name' has a build that leaves package.json without a scripts object of strings"
    continue
  fi

  problems=$(jq -r --arg name "$name" --argjson written "$written" '.[] | select(.name == $name)
    | (if has("scripts") then .scripts else {} end) as $declared
    | ($written | to_entries[] | select(.key as $k | $declared | has($k) | not)
      | "has a build that writes script \(.key | tojson) as \(.value | tojson), which its scripts field does not declare"),
      ($written | to_entries[] | select(.key as $k | $declared | has($k) and .[$k] != $written[$k])
      | "declares script \(.key | tojson) as \($declared[.key] | tojson), but its build writes \(.value | tojson)"),
      ($declared | to_entries[] | select(.key as $k | $written | has($k) | not)
      | "declares script \(.key | tojson), which its build never writes")' "$manifest")

  if [ -n "$problems" ]; then
    while IFS= read -r problem; do
      report "entry '$name' $problem"
    done <<< "$problems"
  fi
done < <(jq -r '.[] | select((.build | type) == "string" or has("scripts"))
  | select((has("scripts") | not) or (.scripts | type == "object" and all(.[]; type == "string"))) | .name' "$manifest")

while IFS=$'\t' read -r name source repo; do
  report "entry '$name' gives $source the repo $repo, but repo-sync copies only from zgeoff/tools"
done < <(jq -r '.[] | .name as $n | .files[] | select(has("repo"))
  | select(.repo != "zgeoff/tools")
  | [$n, .source, (.repo | tojson)] | @tsv' "$manifest")

# repo-sync leaves out an entry that holds a key its scripts do not read.
while IFS=$'\t' read -r name key; do
  report "entry '$name' holds $key, which the repo-sync scripts do not read"
done < <(bun "$scripts_dir/repo-sync/collect-unread-manifest-keys.ts" "$manifest")

# Every check below reads a source in this checkout, so it takes only the files
# of zgeoff/tools; the check above reports any other repo.
while IFS=$'\t' read -r name source target; do
  if [ ! -f "$source" ]; then
    report "entry '$name' lists source $source, which does not exist"
    continue
  fi

  if [[ "$target" == .github/workflows/* ]] && ! grep -qF "$marker" "$source"; then
    report "entry '$name' targets $target, but $source lacks the line '$marker'"
  fi
done < <(jq -r '.[] | .name as $n | .files[] | select((.repo // "zgeoff/tools") == "zgeoff/tools")
  | [$n, .source, .target] | @tsv' "$manifest")

# A repo that takes an entry lists only the packages the entry's `packages`
# names, so a code source that imports any other package fails the repo's
# dead-code check, and its run where the package is not installed.
while IFS=$'\t' read -r name source packages; do
  [ -f "$source" ] || continue

  if ! imported=$(bun "$scripts_dir/collect-package-imports.ts" "$source"); then
    report "entry '$name' delivers $source, whose imports cannot be read"
    continue
  fi

  while IFS= read -r package; do
    if [ -n "$package" ] && ! jq -e --arg package "$package" 'index($package)' <<< "$packages" > /dev/null; then
      report "entry '$name' delivers $source, which imports $package, a package its packages field does not list"
    fi
  done <<< "$imported"
done < <(jq -r '.[] | .name as $n
  | (.packages // [] | if type == "array" then tojson else "[]" end) as $p
  | .files[] | select(.source | test("\\.[cm]?[jt]sx?$"))
  | select((.repo // "zgeoff/tools") == "zgeoff/tools")
  | [$n, .source, $p] | @tsv' "$manifest")

# A delivered code file that imports a relative path fails at load in a repo
# that lacks the imported file, so the same entry delivers that file at the
# target the import names.
while IFS=$'\t' read -r name source target; do
  [ -f "$source" ] || continue

  # The package check above reports a source that does not parse.
  imported=$(bun "$scripts_dir/collect-relative-imports.ts" "$source" 2> /dev/null) || continue

  while IFS= read -r specifier; do
    [ -n "$specifier" ] || continue

    # Bun picks among several files for an import without an extension, and the
    # file it picks behind a symlink can't be read back, so the check takes
    # only an import that names its file.
    if [ ! -f "$(dirname "$source")/$specifier" ]; then
      report "entry '$name' delivers $source, which imports $specifier, a path that names no file; write the import as the file's path with its extension"
      continue
    fi

    # An entry may name a symlinked file by its own path or by the file behind it.
    wanted_source=$(realpath -m -s --relative-to=. "$(dirname "$source")/$specifier")
    linked_source=$(realpath -m --relative-to=. "$(dirname "$source")/$specifier")
    wanted_target=$(realpath -m -s --relative-to=. "$(dirname "$target")/$specifier")

    if ! jq -e --arg name "$name" --arg source "$wanted_source" --arg linked "$linked_source" \
      --arg target "$wanted_target" \
      'any(.[] | select(.name == $name) | .files[];
        (.source == $source or .source == $linked) and .target == $target)' \
      "$manifest" > /dev/null; then
      report "entry '$name' delivers $source to $target, which imports $specifier, but the entry does not deliver $wanted_source to $wanted_target"
    fi
  done <<< "$imported"
done < <(jq -r '.[] | .name as $n | .files[] | select(.source | test("\\.[cm]?[jt]sx?$"))
  | select((.repo // "zgeoff/tools") == "zgeoff/tools")
  | [$n, .source, .target] | @tsv' "$manifest")

while IFS=$'\t' read -r name source; do
  report "entry '$name' gives $source an except that is not a list of owner/repo names"
done < <(jq -r '.[] | .name as $n | .files[] | select(has("except"))
  | select((.except | type) != "array"
    or any(.except[]; type != "string" or (test("^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$") | not)))
  | [$n, .source] | @tsv' "$manifest")

# A repo that an `except` names gets each Markdown file of the entry without
# the blocks that need the files it does not receive. A link to such a file
# outside its block would arrive as a dead link, so each Markdown source the
# repo receives is stripped as the sync strips it for that repo, and must then
# link none of that repo's excepted files.

while IFS=$'\t' read -r name repo; do
  root="$staging/$name/$repo"
  excluded=()
  while IFS= read -r target; do
    excluded+=("$root/$target")
  done < <(jq -r --arg name "$name" --arg repo "$repo" \
    '.[] | select(.name == $name) | .files[]
      | select((.except // []) | map(ascii_downcase) | index($repo)) | .target' "$manifest")

  while IFS=$'\t' read -r source target; do
    [ -f "$source" ] || continue
    copy="$root/$target"
    mkdir -p "$(dirname "$copy")"
    cp "$source" "$copy"

    if ! problem=$(bash "$scripts_dir/remove-excluded-blocks.sh" "$copy" "${excluded[@]}" 2>&1); then
      report "entry '$name' cannot strip $source: ${problem#remove-excluded-blocks: }"
      continue
    fi

    while IFS= read -r link; do
      resolved=$(realpath -m "$(dirname "$copy")/$link")
      for path in "${excluded[@]}"; do
        if [ "$resolved" = "$(realpath -m "$path")" ]; then
          report "entry '$name' links $link from $source outside a 'repo-sync needs $link' block, so $repo gets a dead link"
        fi
      done
    done < <(grep -oE '\]\([^)#[:space:]]+' "$copy" | sed 's/^](//' | sort -u)
  done < <(jq -r --arg name "$name" --arg repo "$repo" \
    '.[] | select(.name == $name) | .files[]
      | select(.target | endswith(".md"))
      | select((.except // []) | map(ascii_downcase) | index($repo) | not)
      | select((.repo // "zgeoff/tools") == "zgeoff/tools")
      | [.source, .target] | @tsv' "$manifest")
done < <(jq -r '.[] | .name as $n
  | [.files[] | .except // [] | select(type == "array") | .[] | strings | ascii_downcase] | unique | .[]
  | [$n, .] | @tsv' "$manifest")

# This repo keeps a .claude/skill-gate.json of its own, with gates on top of
# the shared rules that repo-sync delivers to that path elsewhere, so the copy
# must still hold every shared ignore entry and gate.
own_rules=.claude/skill-gate.json

while IFS=$'\t' read -r name source; do
  if [ ! -f "$source" ] || [ ! -f "$own_rules" ]; then
    continue
  fi

  if ! missing=$(jq -rn --slurpfile shared "$source" --slurpfile own "$own_rules" '
    $shared[0] as $s | $own[0] as $o
    | (($s.ignore // [])[] | select(. as $i | ($o.ignore // []) | any(.[]; . == $i) | not)
      | "ignore entry \(tojson)"),
      (($s.gates // [])[] | select(. as $g | ($o.gates // []) | any(.[]; . == $g) | not)
      | "gate \(tojson)")' 2>&1); then
    report "entry '$name' delivers $source, but $own_rules or the source is not readable JSON: $missing"
    continue
  fi

  while IFS= read -r item; do
    if [ -n "$item" ]; then
      report "entry '$name' delivers $source, but this repo's $own_rules lacks its $item"
    fi
  done <<< "$missing"
done < <(jq -r --arg target "$own_rules" '.[] | .name as $n | .files[] | select(.target == $target)
  | select((.repo // "zgeoff/tools") == "zgeoff/tools")
  | [$n, .source] | @tsv' "$manifest")

# A repo takes an opt-in entry only when its stub includes it or an entry it
# takes needs it, so a Markdown file that links another entry's file arrives
# with a dead link unless that entry reaches every repo or is needed. A link
# that resolves to no target, such as an example in a code block, passes.
if links=$(bun "$scripts_dir/repo-sync/read-undelivered-links.ts" "$manifest" 2> "$staging/links.err"); then
  while IFS=$'\t' read -r name source link owners; do
    if [ -n "$name" ]; then
      report "entry '$name' links $link from $source, which $owners delivers; add it to the entry's needs"
    fi
  done <<< "$links"
elif [ "$?" -eq 3 ]; then
  report "the repo-sync scripts cannot parse $manifest, so the sync would refuse it"
else
  report "the Markdown sources cannot be read for the link rule: $(cat "$staging/links.err")"
fi

exit "$errors"
