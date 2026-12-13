const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const flowdelta = require('../packages/flowdelta/eslint/index.cjs');
const { lint } = require('../flowdelta.config.json');

// the flowdelta rules (size ceilings and vague names) look only at functions tagged @step or @flow, and report warnings; the limits are in flowdelta.config.json
module.exports = defineConfig([expoConfig, flowdelta.configs.recommended(lint), { ignores: ['dist/*', '.expo/*'] }]);
