export default function getExportedLocalName(specifier) {
  return specifier.local.type === 'Identifier' ? specifier.local.name : specifier.local.value;
}
