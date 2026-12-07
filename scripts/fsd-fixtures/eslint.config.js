import featureSliced from '@conarti/eslint-plugin-feature-sliced';
import typescriptParser from '@typescript-eslint/parser';

const fsdLayers = [
  { name: 'shared', hasSlices: false },
  'entities',
  'features',
  'widgets',
  'pages',
  { name: 'app', hasSlices: false },
];

export default [
  {
    ...featureSliced({
      sortImports: false,
      layers: fsdLayers,
      layersSlices: {
        allowTypeImports: false,
      },
    }),
    files: ['scripts/fsd-fixtures/src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: typescriptParser,
      sourceType: 'module',
      ecmaVersion: 'latest',
    },
  },
  {
    files: ['scripts/fsd-fixtures/server/**/*.{ts,tsx}'],
    languageOptions: {
      parser: typescriptParser,
      sourceType: 'module',
      ecmaVersion: 'latest',
    },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/*', '**/src/*'],
              message: 'server/ must not import from src/',
            },
          ],
        },
      ],
    },
  },
];