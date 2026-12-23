import { Kind, TypeInfo, visit, visitWithTypeInfo } from 'graphql';
import type { DocumentNode, NamedTypeNode } from 'graphql';
import { graphqlSchema } from './graphql-schema.ts';

// The fields a document names that the schema lacks, and the types its fragments are on. This reads
// the document itself, so a directive such as @skip hides nothing.
export function collectUnanswered(document: DocumentNode): readonly string[] {
  const names = new Set<string>();
  const typeInfo = new TypeInfo(graphqlSchema);

  const collectType = (condition: NamedTypeNode | undefined) => {
    if (condition !== undefined && graphqlSchema.getType(condition.name.value) === undefined) {
      names.add(condition.name.value);
    }
  };

  visit(
    document,
    visitWithTypeInfo(typeInfo, {
      [Kind.FIELD]: (node) => {
        const field = node.name.value;

        // The package defines the two introspection fields itself, for this part of the schema.
        const isIntrospection = field === '__schema' || field === '__type';

        // A field below an unknown one has no parent type, so only the outer one is named.
        if (isIntrospection || (typeInfo.getParentType() && !typeInfo.getFieldDef())) {
          names.add(field);
        }
      },
      [Kind.FRAGMENT_DEFINITION]: (node) => {
        collectType(node.typeCondition);
      },
      [Kind.INLINE_FRAGMENT]: (node) => {
        collectType(node.typeCondition);
      },
    }),
  );

  return [...names];
}
