import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: ['.next/**', 'node_modules/**', 'public/**', 'scripts/**', 'next-env.d.ts'] },
  {
    rules: {
      // R3F mutates three.js objects inside useFrame by design.
      'react-hooks/immutability': 'off',
      'react/no-unknown-property': 'off',
    },
  },
];
export default config;
