const typedReactHooks = new Set([
  "useState",
  "useRef",
  "useMemo",
  "useContext",
  "useEffectEvent",
  "useReducer",
]);

function findReactHook(source, node) {
  const { callee } = node;
  const bindingName = callee.type === "MemberExpression" ? callee.object.name : callee.name;
  if (!bindingName) return;

  for (let scope = source.getScope(node); scope; scope = scope.upper) {
    const variable = scope.set.get(bindingName);
    if (!variable) continue;

    const [definition] = variable.defs;
    const isReactImport =
      definition?.type === "ImportBinding" && definition.parent.source.value === "react";
    if (!isReactImport) return;

    const specifier = definition.node;
    if (callee.type === "Identifier" && specifier.type === "ImportSpecifier") {
      return specifier.imported.name;
    }
    const isReactMember =
      callee.type === "MemberExpression" &&
      !callee.computed &&
      specifier.type !== "ImportSpecifier";
    if (isReactMember) {
      return callee.property.name;
    }

    return;
  }
}

const functionTypes = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression",
]);

function countConditions(node) {
  if (node.type !== "LogicalExpression") return 1;

  return countConditions(node.left) + countConditions(node.right);
}

function getMaxConditions(root, sourceCode) {
  let maxConditions = 0;

  function visit(value) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const child of value) visit(child);

      return;
    }
    if (typeof value.type !== "string") return;

    if (value.type === "LogicalExpression") {
      const conditions = countConditions(value);
      if (conditions > maxConditions) maxConditions = conditions;
    }

    for (const key of sourceCode.visitorKeys[value.type] ?? []) {
      visit(value[key]);
    }
  }

  visit(root);

  return maxConditions;
}

function getCallDepth(root, sourceCode) {
  let maxDepth = 0;

  function visit(value, depth) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const child of value) visit(child, depth);

      return;
    }
    if (typeof value.type !== "string") return;

    let nextDepth = functionTypes.has(value.type) ? 0 : depth;
    if (value.type === "CallExpression" || value.type === "NewExpression") {
      nextDepth += 1;
      if (nextDepth > maxDepth) maxDepth = nextDepth;
    }

    for (const key of sourceCode.visitorKeys[value.type] ?? []) {
      visit(value[key], nextDepth);
    }
  }

  visit(root, 0);

  return maxDepth;
}

function getActionNode(statement) {
  if (statement.type === "ReturnStatement" || statement.type === "ThrowStatement") {
    return statement.argument ?? null;
  }
  if (statement.type === "ExpressionStatement") {
    return statement.expression;
  }
  const hasNoAction =
    statement.type === "BreakStatement" ||
    statement.type === "ContinueStatement" ||
    statement.type === "EmptyStatement";
  if (hasNoAction) return null;

  return statement;
}

function getInlineBranches(node) {
  if (node.type === "IfStatement") {
    const branches = [];
    if (node.consequent.type !== "BlockStatement") branches.push(node.consequent);
    const hasInlineElse =
      node.alternate &&
      node.alternate.type !== "BlockStatement" &&
      node.alternate.type !== "IfStatement";
    if (hasInlineElse) {
      branches.push(node.alternate);
    }

    return branches;
  }

  return node.body.type === "BlockStatement" ? [] : [node.body];
}

const rules = {
  "condition-complexity": {
    meta: {
      type: "suggestion",
      schema: [
        {
          type: "object",
          properties: {
            maxLength: { type: "integer", minimum: 1 },
            maxLines: { type: "integer", minimum: 1 },
            maxConditions: { type: "integer", minimum: 1 },
          },
          additionalProperties: false,
        },
      ],
    },
    create(context) {
      const options = context.options[0] ?? {};
      const maxLength = options.maxLength ?? 80;
      const maxLines = options.maxLines ?? 1;
      const maxConditions = options.maxConditions ?? 3;
      const source = context.sourceCode;

      return {
        IfStatement(node) {
          const test = node.test;
          const length = source.getText(test).length;
          const lines = test.loc.end.line - test.loc.start.line + 1;
          const conditions = getMaxConditions(test, source);
          const violations = [];

          if (length > maxLength) violations.push(`length ${length} > ${maxLength}`);
          if (lines > maxLines) violations.push(`lines ${lines} > ${maxLines}`);
          if (conditions > maxConditions) {
            violations.push(`conditions ${conditions} > ${maxConditions}`);
          }
          if (!violations.length) return;

          context.report({
            node: test,
            message: `If condition is too complex (${violations.join(", ")}). Extract it into a named constant.`,
          });
        },
      };
    },
  },
  "inline-control-complexity": {
    meta: {
      type: "suggestion",
      fixable: "code",
      schema: [
        {
          type: "object",
          properties: {
            maxLength: { type: "integer", minimum: 1 },
            maxConditions: { type: "integer", minimum: 1 },
            maxCallDepth: { type: "integer", minimum: 1 },
          },
          additionalProperties: false,
        },
      ],
    },
    create(context) {
      const options = context.options[0] ?? {};
      const maxLength = options.maxLength ?? 100;
      const maxConditions = options.maxConditions ?? 2;
      const maxCallDepth = options.maxCallDepth ?? 2;
      const source = context.sourceCode;

      function check(node) {
        if (node.loc.start.line !== node.loc.end.line) return;
        const branches = getInlineBranches(node);
        if (!branches.length) return;

        const actions = branches.map(getActionNode).filter(Boolean);
        const length = Math.max(0, ...actions.map((action) => source.getText(action).length));
        const conditions = Math.max(
          0,
          ...actions.map((action) => getMaxConditions(action, source)),
        );
        const callDepth = Math.max(0, ...actions.map((action) => getCallDepth(action, source)));
        const violations = [];

        if (length > maxLength) violations.push(`length ${length} > ${maxLength}`);
        if (conditions > maxConditions) {
          violations.push(`conditions ${conditions} > ${maxConditions}`);
        }
        if (callDepth > maxCallDepth) violations.push(`call depth ${callDepth} > ${maxCallDepth}`);
        if (!violations.length) return;

        const baseIndent = source.lines[node.loc.start.line - 1].match(/^[ \t]*/u)?.[0] ?? "";
        const replacements = branches.map((branch) => ({
          branch,
          text: `{\n${baseIndent}  ${source.getText(branch)}\n${baseIndent}}`,
        }));

        context.report({
          node,
          message: `Inline control body is too complex (${violations.join(", ")}). Wrap the body in braces.`,
          fix: (fixer) => replacements.map(({ branch, text }) => fixer.replaceText(branch, text)),
        });
      }

      return {
        IfStatement: check,
        ForStatement: check,
        ForInStatement: check,
        ForOfStatement: check,
        WhileStatement: check,
        DoWhileStatement: check,
      };
    },
  },
  "no-inline-http-error": {
    create(context) {
      const filename = context.filename.replaceAll("\\", "/");
      if (!/(?:^|\/)(?:server|src\/(?:hooks|lib)\/server)\//u.test(filename)) return {};

      return {
        CallExpression(node) {
          if (node.callee.type !== "Identifier" || node.callee.name !== "status") return;
          const body = node.arguments[1];
          if (body?.type !== "ObjectExpression") return;
          const error = body.properties.find(
            (property) =>
              property.type === "Property" &&
              !property.computed &&
              ((property.key.type === "Identifier" && property.key.name === "error") ||
                (property.key.type === "Literal" && property.key.value === "error")),
          );
          if (error) {
            context.report({
              node: error,
              message: "Use a centralized API_ERRORS body for HTTP errors.",
            });
          }
        },
      };
    },
  },
  "no-smart-punctuation": {
    create(context) {
      function check(node, text) {
        const match = typeof text === "string" && text.match(/[«»“”‘’—]/u);
        if (match) {
          context.report({ node, message: `Replace typographic punctuation (${match[0]}).` });
        }
      }

      return {
        Literal: (node) => check(node, node.value),
        TemplateElement: (node) => check(node, node.value.cooked ?? node.value.raw),
        JSXText: (node) => check(node, node.value),
      };
    },
  },
  "no-const-assertion": {
    create(context) {
      function report(node) {
        const type = node.typeAnnotation;
        if (type.type !== "TSTypeReference" || type.typeName.name !== "const") return;
        context.report({
          node,
          message: "Use a type annotation or satisfies instead of a const assertion.",
        });
      }

      return { TSAsExpression: report, TSTypeAssertion: report };
    },
  },
  "prefer-attempt": {
    create(context) {
      return {
        TryStatement(node) {
          if (node.handler) {
            context.report({
              node: node.handler,
              message: "Use attempt or attemptSync for error handling.",
            });
          }
        },
      };
    },
  },
  "prefer-separate-default-export": {
    create(context) {
      const filename = context.filename.replaceAll("\\", "/");
      if (!/(?:^|\/)src\/.*\.tsx$/u.test(filename)) return {};

      return {
        ExportDefaultDeclaration(node) {
          if (node.declaration.type !== "FunctionDeclaration") return;

          context.report({
            node,
            message: "Declare the function separately and export it with `export default Name;`.",
          });
        },
      };
    },
  },
  "explicit-react-hook-types": {
    create(context) {
      return {
        CallExpression(node) {
          if (node.typeArguments || node.typeParameters) return;
          const hook = findReactHook(context.sourceCode, node);
          if (typedReactHooks.has(hook)) {
            context.report({
              node: node.callee,
              message: `Provide explicit type arguments for ${hook}.`,
            });
          }
        },
      };
    },
  },
  "no-comments": {
    create(context) {
      const filename = context.filename.replaceAll("\\", "/");
      const allowsJsdoc = /(?:^|\/)src\/(?:config|lib)\//u.test(filename);

      return {
        Program() {
          for (const comment of context.sourceCode.getAllComments()) {
            if (allowsJsdoc && comment.type === "Block" && /^\*(?!\*)/u.test(comment.value)) {
              continue;
            }
            context.report({ loc: comment.loc, message: "Remove the comment from src/." });
          }
        },
      };
    },
  },
  "types-directory": {
    create(context) {
      if (context.filename.replaceAll("\\", "/").includes("/src/types/")) return {};
      function report(node) {
        context.report({ node, message: "Move this declaration to src/types/." });
      }

      return {
        TSInterfaceDeclaration: report,
        TSTypeAliasDeclaration: report,
        TSEnumDeclaration: report,
      };
    },
  },
};

export default { meta: { name: "project" }, rules };
