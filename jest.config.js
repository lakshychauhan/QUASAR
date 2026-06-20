module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  setupFiles: ['<rootDir>/tests/setup.js'],
  modulePathIgnorePatterns: ['<rootDir>/public/'],
  testTimeout: 15000,
  verbose: true,
  coverageDirectory: 'coverage',
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '/tests/',
    '/scripts/',
    '/public/'
  ],
  collectCoverageFrom: [
    'backend/**/*.js',
    '!backend/logs/**',
    '!backend/backups/**',
    '!backend/uploads/**'
  ]
};
