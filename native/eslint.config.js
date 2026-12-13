const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const flowmap = require('../packages/flowmap/eslint/index.cjs');
const { lint } = require('../flowmap.config.json');

// the flowmap rules (size ceilings and vague names) look only at functions tagged @step or @flow, and report warnings; the limits are in flowmap.config.json
module.exports = defineConfig([expoConfig, flowmap.configs.recommended(lint), { ignores: ['dist/*', '.expo/*'] }]);
