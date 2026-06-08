#!/usr/bin/env node
/**
 * ServiceNow Usage Tracker CLI
 *
 * Generates usage tracking fluent files for a ServiceNow scoped application.
 */

import { Command } from 'commander';
import { FluentGenerator } from '../generate/FluentGenerator';

const program = new Command();

program
    .name('sn-usage-tracker')
    .description('ServiceNow spoke usage tracking — generate fluent files (table, ACLs, Script Include) for a given scope')
    .version('1.0.0');

program
    .command('generate')
    .description('Generate usage tracking fluent files for a ServiceNow scoped app')
    .requiredOption('-s, --scope <scope>',    'ServiceNow scope prefix (e.g. x_emsn_sym_core)')
    .option('-o, --output <dir>',             'Output directory for generated files', 'src/fluent/usage-tracker')
    .option('-n, --app-name <name>',          'Application display name (default: derived from scope)')
    .option('--app-sys-id <sysId>',           'App sys_id to embed in every event record')
    .option('--keys-file <path>',             'Path to consumer keys.ts for Now.ID injection')
    .option('-f, --force',                    'Overwrite existing files')
    .option('-v, --verbose',                  'Show detailed output')
    .action((options: {
        scope:     string;
        output:    string;
        appName?:  string;
        appSysId?: string;
        keysFile?: string;
        force?:    boolean;
        verbose?:  boolean;
    }) => {
        console.log('');
        console.log('=== Generate Usage Tracker Fluent Files ===');
        console.log('');
        console.log(`Scope:   ${options.scope}`);
        console.log(`Output:  ${options.output}`);
        if (options.appSysId) console.log(`App ID:  ${options.appSysId}`);
        console.log('');

        const generator = new FluentGenerator({
            scope:    options.scope,
            outputDir: options.output,
            appName:  options.appName,
            appSysId: options.appSysId,
            keysFile: options.keysFile,
            force:    options.force,
            verbose:  options.verbose,
        });

        const result = generator.generate();

        if (result.filesGenerated.length > 0) {
            console.log('Generated:');
            result.filesGenerated.forEach(f => console.log(`  + ${f}`));
        }
        if (result.filesSkipped.length > 0) {
            console.log('Skipped (already exist):');
            result.filesSkipped.forEach(f => console.log(`  - ${f}`));
        }

        console.log('');
        console.log('Done.');
        console.log('');
        console.log('Next steps:');
        console.log('  1. Add the generated files to your build (they will be picked up by now-sdk)');
        console.log('  2. In your Hub action scripts, use:');
        console.log('       var tracker = new UsageTracker();');
        console.log('       var session = tracker.start({ action: \'<your.action.name>\' });');
        console.log('       session.setPayload(inputs);');
        console.log('       // ... call external system ...');
        console.log('       session.finish(outputs);');
        console.log('');
    });

program.parse(process.argv);
