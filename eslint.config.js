import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'public/engine', 'scripts'] },
  ...tseslint.configs.recommended,
)
