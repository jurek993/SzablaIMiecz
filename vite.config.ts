import { defineConfig } from 'vitest/config';

const isGitHubPagesBuild = process.env.GITHUB_PAGES === 'true';
const repositoryName = process.env.GITHUB_REPOSITORY?.split('/')[1];

if (isGitHubPagesBuild && !repositoryName) {
  throw new Error('GITHUB_REPOSITORY is required for a GitHub Pages build.');
}

export default defineConfig({
  base: isGitHubPagesBuild ? `/${repositoryName}/` : '/',
  test: {
    include: ['tests/**/*.test.ts'],
  },
});

