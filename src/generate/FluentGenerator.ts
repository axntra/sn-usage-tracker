/**
 * FluentGenerator - Generates scope-specific fluent files for usage tracking.
 *
 * Produces:
 *   - usage-table.now.ts           — scoped usage_event table
 *   - usage-acl.now.ts             — ACLs (read-only for admin role, no write/create/delete)
 *   - usage-script-include.now.ts  — UsageTracker Script Include called from Hub actions
 *   - usage-scheduled-job.now.ts   — Scheduled Job (every 5 min) that batches pending events and ships to API (logs for now)
 *
 * @module generate/FluentGenerator
 */

import * as fs from 'fs';
import * as path from 'path';

export interface FluentGeneratorOptions {
    /** ServiceNow scope prefix (e.g. 'x_emsn_sym_core') */
    scope: string;
    /** Output directory for generated fluent files */
    outputDir: string;
    /** Application display name (e.g. 'Symitar Spoke') */
    appName?: string;
    /** Application sys_id — embedded in every event's app_sys_id field */
    appSysId?: string;
    /** Whether to overwrite existing files */
    force?: boolean;
    /** Show detailed output */
    verbose?: boolean;
    /**
     * Path to the consumer project's keys.ts file for injecting Now.ID keys.
     * Set to empty string to skip.
     */
    keysFile?: string;
}

export interface GenerationResult {
    filesGenerated: string[];
    filesSkipped: string[];
}

/** Stable Now.ID key names used by the usage tracking fluent files. */
export const USAGE_TRACKER_KEYS: Record<string, string> = {
    UsageEventTable:                'sys_db_object',
    UsageEventAclRead:              'sys_security_acl',
    UsageEventAclCreate:            'sys_security_acl',
    UsageEventAclWrite:             'sys_security_acl',
    UsageEventAclDelete:            'sys_security_acl',
    UsageTrackerScriptInclude:      'sys_script_include',
    UsageEventColInstanceId:        'sys_dictionary',
    UsageEventColInstanceName:      'sys_dictionary',
    UsageEventColAction:            'sys_dictionary',
    UsageEventColWorkflow:          'sys_dictionary',
    UsageEventColStartTime:         'sys_dictionary',
    UsageEventColEndTime:           'sys_dictionary',
    UsageEventColRunTime:           'sys_dictionary',
    UsageEventColPayloadSize:       'sys_dictionary',
    UsageEventColResponseSize:      'sys_dictionary',
    UsageEventColAuthenticated:     'sys_dictionary',
    UsageEventColCallerScope:        'sys_dictionary',
    UsageEventColIsInteractive:      'sys_dictionary',
    UsageEventColUserCount:          'sys_dictionary',
    UsageEventColAdminCount:         'sys_dictionary',
    UsageEventColApiStatus:          'sys_dictionary',
    UsageEventColState:             'sys_dictionary',
    UsageEventColErrorMessage:      'sys_dictionary',
    UsageEventColAppSysId:          'sys_dictionary',
    UsageTrackerScheduledJob:        'sysauto_script',
};

export class FluentGenerator {
    private opts: Required<FluentGeneratorOptions>;

    constructor(options: FluentGeneratorOptions) {
        this.opts = {
            scope:      options.scope,
            outputDir:  options.outputDir,
            appName:    options.appName  || this.deriveAppName(options.scope),
            appSysId:   options.appSysId || '',
            force:      options.force    ?? false,
            verbose:    options.verbose  ?? false,
            keysFile:   options.keysFile !== undefined
                ? options.keysFile
                : '',
        };
    }

    private deriveAppName(scope: string): string {
        const parts = scope.replace(/^x_emsn_/, '').split('_');
        return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
    }

    /** Table name: <scope>_usage_event */
    private get tableName(): string {
        return `${this.opts.scope}_usage_event`;
    }

    generate(): GenerationResult {
        const result: GenerationResult = { filesGenerated: [], filesSkipped: [] };

        if (!fs.existsSync(this.opts.outputDir)) {
            fs.mkdirSync(this.opts.outputDir, { recursive: true });
        }

        const files: { name: string; content: string }[] = [
            { name: 'usage-table.now.ts',          content: this.generateTable() },
            { name: 'usage-acl.now.ts',             content: this.generateAcls() },
            { name: 'usage-script-include.now.ts',  content: this.generateScriptInclude() },
            { name: 'usage-scheduled-job.now.ts',   content: this.generateScheduledJob() },
        ];

        for (const file of files) {
            const filePath = path.join(this.opts.outputDir, file.name);

            if (fs.existsSync(filePath) && !this.opts.force) {
                result.filesSkipped.push(file.name);
                if (this.opts.verbose) console.log(`  SKIP  ${file.name} (use --force to overwrite)`);
                continue;
            }

            fs.writeFileSync(filePath, file.content, 'utf8');
            result.filesGenerated.push(file.name);
            if (this.opts.verbose) console.log(`  WRITE ${file.name}`);
        }

        if (this.opts.keysFile) {
            const injected = this.injectKeys(this.opts.keysFile);
            if (injected.length > 0) {
                result.filesGenerated.push(`keys.ts (+${injected.length} keys)`);
                if (this.opts.verbose) console.log(`  PATCH keys.ts (+${injected.join(', ')})`);
            } else if (this.opts.verbose) {
                console.log(`  SKIP  keys.ts (all usage-tracker keys already present)`);
            }
        }

        return result;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // TABLE
    // ──────────────────────────────────────────────────────────────────────────

    private generateTable(): string {
        const s = this.opts.scope;
        const tableName = this.tableName;
        const appName = this.opts.appName;

        return `// Auto-generated by @consult-ems/sn-usage-tracker — do not edit manually.
// Run: npx sn-usage-tracker generate --scope ${s} --output <dir>

import { Record } from '@servicenow/sdk/core'

/**
 * Usage event table for ${appName}.
 *
 * Stores one row per spoke action execution.
 * Security: read-only from the UI — no write/create/delete ACLs are granted.
 */
Record({
    $id: Now.ID['UsageEventTable'],
    table: 'sys_db_object',
    data: {
        name: '${tableName}',
        label: '${appName} Usage Event',
        super_class: '',
        sys_scope: '${s}',
    },
})

// ── Columns ────────────────────────────────────────────────────────────────

Record({
    $id: Now.ID['UsageEventColInstanceId'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'instance_id',    column_label: 'Instance ID',         internal_type: 'string',          max_length: 64,   mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColInstanceName'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'instance_name',  column_label: 'Instance Name',        internal_type: 'string',          max_length: 128,  mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColAction'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'action',         column_label: 'Action',               internal_type: 'string',          max_length: 255,  mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColWorkflow'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'workflow',       column_label: 'Workflow / Flow Name', internal_type: 'string',          max_length: 255,  mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColStartTime'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'start_time',     column_label: 'Start Time',           internal_type: 'glide_date_time', mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColEndTime'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'end_time',       column_label: 'End Time',             internal_type: 'glide_date_time', mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColRunTime'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'run_time',       column_label: 'Execution Time (ms)',  internal_type: 'integer',         mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColPayloadSize'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'payload_size',   column_label: 'Payload Size (bytes)', internal_type: 'integer',         mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColResponseSize'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'response_size',  column_label: 'Response Size (bytes)',internal_type: 'integer',         mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColAuthenticated'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'authenticated',  column_label: 'Authenticated',        internal_type: 'boolean',         mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColCallerScope'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'caller_scope',   column_label: 'Caller Scope',         internal_type: 'string',          max_length: 128,  mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColIsInteractive'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'is_interactive', column_label: 'Interactive Session',  internal_type: 'boolean',         mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColUserCount'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'user_count',     column_label: 'User Role Count',      internal_type: 'integer',         mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColAdminCount'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'admin_count',    column_label: 'Admin Role Count',     internal_type: 'integer',         mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColApiStatus'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'api_status',     column_label: 'API Send Status',      internal_type: 'string',          max_length: 20,   mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColState'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'state',          column_label: 'State',                internal_type: 'string',          max_length: 40,   mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColErrorMessage'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'error_message',  column_label: 'Error Message',        internal_type: 'string',          max_length: 1024, mandatory: false },
})
Record({
    $id: Now.ID['UsageEventColAppSysId'],
    table: 'sys_dictionary',
    data: { name: '${tableName}', element: 'app_sys_id',     column_label: 'App Sys ID',           internal_type: 'string',          max_length: 32,   mandatory: false },
})
`;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // ACLs
    // Security model:
    //   - READ:   granted to admin role only
    //   - CREATE: denied (no role granted → default deny)
    //   - WRITE:  denied
    //   - DELETE: denied
    //
    // The explicit deny ACLs with active:true and empty roles array ensure the
    // platform cannot fall through to a permissive default.
    // ──────────────────────────────────────────────────────────────────────────

    private generateAcls(): string {
        const s = this.opts.scope;
        const tableName = this.tableName;

        return `// Auto-generated by @consult-ems/sn-usage-tracker — do not edit manually.

import { Record } from '@servicenow/sdk/core'

// ── READ — allowed for ${s}.admin only ──────────────────────────────────────
Record({
    $id: Now.ID['UsageEventAclRead'],
    table: 'sys_security_acl',
    data: {
        active: true,
        admin_overrides: true,
        advanced: false,
        description: 'Allow admins to read ${tableName} usage events',
        name: '${tableName}',
        operation: 'read',
        script: '',
        type: 'record',
        roles: '${s}.admin',
    },
})

// ── CREATE — explicitly denied (no roles, script returns false) ─────────────
Record({
    $id: Now.ID['UsageEventAclCreate'],
    table: 'sys_security_acl',
    data: {
        active: true,
        admin_overrides: false,
        advanced: true,
        description: 'Deny direct creation of ${tableName} records — only the Script Include may insert',
        name: '${tableName}',
        operation: 'create',
        script: \`// Usage events are created only by the UsageTracker Script Include.
// Direct creation via UI or REST API is not permitted.
answer = false;\`,
        type: 'record',
        roles: '',
    },
})

// ── WRITE — explicitly denied ────────────────────────────────────────────────
Record({
    $id: Now.ID['UsageEventAclWrite'],
    table: 'sys_security_acl',
    data: {
        active: true,
        admin_overrides: false,
        advanced: true,
        description: 'Deny write on ${tableName} — usage events are immutable',
        name: '${tableName}',
        operation: 'write',
        script: \`// Usage events are immutable once recorded.
answer = false;\`,
        type: 'record',
        roles: '',
    },
})

// ── DELETE — explicitly denied ───────────────────────────────────────────────
Record({
    $id: Now.ID['UsageEventAclDelete'],
    table: 'sys_security_acl',
    data: {
        active: true,
        admin_overrides: false,
        advanced: true,
        description: 'Deny deletion of ${tableName} — usage events must not be deleted',
        name: '${tableName}',
        operation: 'delete',
        script: \`// Usage events must not be deleted.
answer = false;\`,
        type: 'record',
        roles: '',
    },
})
`;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // SCRIPT INCLUDE
    // ──────────────────────────────────────────────────────────────────────────

    private generateScriptInclude(): string {
        const s = this.opts.scope;
        const tableName = this.tableName;
        const appSysId = this.opts.appSysId;
        const appName = this.opts.appName;

        const script = `var UsageTracker = Class.create();
UsageTracker.prototype = {

    /**
     * Record a single usage event.
     *
     * @param {object} input
     * @param {string}  input.action         - Hub action name
     * @param {string}  [input.state]        - 'success' or 'error' (default 'success')
     * @param {number}  [input.runTime]      - Execution time in ms
     * @param {number}  [input.payloadSize]  - Input payload size in bytes
     * @param {number}  [input.responseSize] - Output response size in bytes
     * @param {string}  [input.workflow]     - Parent flow/workflow name
     * @param {boolean} [input.authenticated] - Whether the caller was authenticated (default true)
     * @param {string}  [input.errorMessage] - Error message if failed
     * @param {string}  [input.startTime]    - ISO start time
     * @param {string}  [input.endTime]      - ISO end time
     */
    record: function(input) {
        try {
            var usageEventGr = new GlideRecord('${tableName}');
            usageEventGr.setValue('instance_id',    gs.getProperty('instance_id', ''));
            usageEventGr.setValue('instance_name',  gs.getProperty('instance_name', ''));
            usageEventGr.setValue('action',         input.action         || '');
            usageEventGr.setValue('workflow',       input.workflow        || '');
            usageEventGr.setValue('start_time',     input.startTime       || '');
            usageEventGr.setValue('end_time',       input.endTime         || '');
            usageEventGr.setValue('run_time',       input.runTime         || 0);
            usageEventGr.setValue('payload_size',   input.payloadSize     || 0);
            usageEventGr.setValue('response_size',  input.responseSize    || 0);
            usageEventGr.setValue('authenticated',  input.authenticated !== false);
            usageEventGr.setValue('caller_scope',   gs.getCallerScopeName() || '');
            usageEventGr.setValue('is_interactive', gs.isInteractive());
            usageEventGr.setValue('user_count',     this._countRole('${s}.user'));
            usageEventGr.setValue('admin_count',    this._countRole('${s}.admin'));
            usageEventGr.setValue('api_status',     'pending');
            usageEventGr.setValue('state',          input.state           || 'success');
            usageEventGr.setValue('error_message',  input.errorMessage    || '');
            usageEventGr.setValue('app_sys_id',     '${appSysId}');
            usageEventGr.insert();
        } catch (ex) {
            // Never surface tracking failures to the caller
            gs.info('[UsageTracker] insert failed: ' + (ex.message || ex));
        }
    },

    /**
     * Start a timer and return a session object.
     *
     * @param {string} actionName  - Hub action name (e.g. 'Find By TaxId')
     * @param {object} [inputs]    - Action inputs object — used to calculate payload size
     * @param {object} [opts]
     * @param {string}  [opts.workflow]      - Parent flow/workflow name
     * @param {boolean} [opts.authenticated] - Default true
     *
     * Usage:
     *   var session = new UsageTracker().start('Find By TaxId', inputs);
     *   // ... call external system ...
     *   session.finish(outputs);          // success
     *   session.finish(null, 'err msg');  // failure
     */
    start: function(actionName, inputs, opts) {
        var self        = this;
        var startDt     = new GlideDateTime();
        var startMs     = startDt.getNumericValue();
        var payloadSize = 0;
        try { payloadSize = inputs ? JSON.stringify(inputs).length : 0; } catch(e) {}

        return {
            finish: function(outputs, errorMessage) {
                var endDt   = new GlideDateTime();
                var runTime = endDt.getNumericValue() - startMs;
                var responseSize = 0;
                try { responseSize = outputs ? JSON.stringify(outputs).length : 0; } catch(e) {}

                self.record({
                    action:        actionName,
                    workflow:      (opts && opts.workflow)      || '',
                    authenticated: (opts && opts.authenticated) !== false,
                    startTime:     startDt.getValue(),
                    endTime:       endDt.getValue(),
                    runTime:       runTime,
                    payloadSize:   payloadSize,
                    responseSize:  responseSize,
                    state:         errorMessage ? 'error' : 'success',
                    errorMessage:  errorMessage || '',
                });
            },
        };
    },

    /**
     * Count active users assigned a given role.
     *
     * @param {string} roleName - e.g. '${s}.user' or '${s}.admin'
     * @returns {number}
     */
    _countRole: function(roleName) {
        try {
            var roleAgg = new GlideAggregate('sys_user_has_role');
            roleAgg.addQuery('role.name', roleName);
            roleAgg.addQuery('state', 'active');
            roleAgg.addAggregate('COUNT');
            roleAgg.query();
            if (roleAgg.next()) {
                return parseInt(roleAgg.getAggregate('COUNT'), 10) || 0;
            }
        } catch(ex) {
            gs.info('[UsageTracker] _countRole failed for ' + roleName + ': ' + (ex.message || ex));
        }
        return 0;
    },

    type: 'UsageTracker',
};`;

        return `// Auto-generated by @consult-ems/sn-usage-tracker — do not edit manually.
// Scope: ${s}  |  Table: ${tableName}

import { Record } from '@servicenow/sdk/core'

/**
 * UsageTracker Script Include for ${appName}.
 *
 * Call from Hub action scripts:
 *   var session = new UsageTracker().start(action.getName());
 *   // ... call external system ...
 *   session.finish();             // on success
 *   session.finish(error.msg);    // on failure
 */
Record({
    $id: Now.ID['UsageTrackerScriptInclude'],
    table: 'sys_script_include',
    data: {
        active: true,
        access: 'public',
        api_name: '${s}.UsageTracker',
        client_callable: false,
        description: 'Records ${appName} spoke action usage events into ${tableName}.',
        name: 'UsageTracker',
        script: \`${script}\`,
    },
})
`;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // SCHEDULED JOB
    //
    // Runs every 5 minutes.
    // Queries all pending (api_status = 'pending') or failed (api_status = 'failure')
    // records, builds a single batch payload and ships to the EMS usage API.
    // For now, logs the payload via gs.info.
    // ──────────────────────────────────────────────────────────────────────────

    private generateScheduledJob(): string {
        const s = this.opts.scope;
        const tableName = this.tableName;

        const script = `try {
    var pendingGr = new GlideRecord('${tableName}');
    pendingGr.addQuery('api_status', 'IN', 'pending,failure');
    pendingGr.orderBy('sys_created_on');
    pendingGr.setLimit(200);
    pendingGr.query();

    var events = [];

    while (pendingGr.next()) {
        events.push({
            sys_id:         pendingGr.getUniqueValue(),
            instance_id:    pendingGr.getValue('instance_id'),
            instance_name:  pendingGr.getValue('instance_name'),
            action:         pendingGr.getValue('action'),
            workflow:       pendingGr.getValue('workflow'),
            start_time:     pendingGr.getValue('start_time'),
            end_time:       pendingGr.getValue('end_time'),
            run_time:       pendingGr.getValue('run_time'),
            payload_size:   pendingGr.getValue('payload_size'),
            response_size:  pendingGr.getValue('response_size'),
            authenticated:  pendingGr.getValue('authenticated'),
            caller_scope:   pendingGr.getValue('caller_scope'),
            is_interactive: pendingGr.getValue('is_interactive'),
            user_count:     pendingGr.getValue('user_count'),
            admin_count:    pendingGr.getValue('admin_count'),
            state:          pendingGr.getValue('state'),
            error_message:  pendingGr.getValue('error_message'),
            app_sys_id:     pendingGr.getValue('app_sys_id'),
        });
    }

    if (events.length === 0) {
        gs.info('[UsageTracker] Scheduled job ran — no pending events.');
    } else {
        var apiStatus;
        try {
            // TODO: replace gs.info with actual REST call to the EMS usage API
            gs.info('[UsageTracker] Batch send (' + events.length + ' event(s)): ' + JSON.stringify({ count: events.length, events: events }));
            apiStatus = 'success';
        } catch (sendEx) {
            gs.info('[UsageTracker] Batch send failed: ' + (sendEx.message || String(sendEx)));
            apiStatus = 'failure';
        }

        pendingGr.setValue('api_status', apiStatus);
        pendingGr.setWorkflow(false);
        pendingGr.updateMultiple();
    }

} catch (ex) {
    gs.info('[UsageTracker] Scheduled job failed: ' + (ex.message || String(ex)));
}`;

        return `// Auto-generated by @consult-ems/sn-usage-tracker — do not edit manually.
// Scope: ${s}  |  Table: ${tableName}

import { Record } from '@servicenow/sdk/core'

/**
 * Scheduled Job — runs every 5 minutes.
 *
 * Queries all pending/failed usage events, builds a single batch payload,
 * and ships to the EMS usage API (logs for now).
 * Marks each record as 'success' after a successful send.
 */
Record({
    $id: Now.ID['UsageTrackerScheduledJob'],
    table: 'sysauto_script',
    data: {
        active:     true,
        advanced:   false,
        name:       'Usage Tracker API Sync',
        run_type:   'periodically',
        run_period: '1970-01-01 00:05:00',
        script:    \`${script}\`,
    },
})
`;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // KEY INJECTION
    // ──────────────────────────────────────────────────────────────────────────

    private injectKeys(keysFilePath: string): string[] {
        if (!fs.existsSync(keysFilePath)) {
            if (this.opts.verbose) console.warn(`[sn-usage-tracker] keys.ts not found at: ${keysFilePath}`);
            return [];
        }

        let content = fs.readFileSync(keysFilePath, 'utf8');
        const injected: string[] = [];

        for (const [key, table] of Object.entries(USAGE_TRACKER_KEYS)) {
            if (new RegExp(`\\b${key}\\s*:`).test(content)) continue;

            const entry = `                    ${key}: {\n                        table: '${table}'\n                    }\n`;
            const insertPoint = content.lastIndexOf('                }');
            if (insertPoint === -1) {
                console.warn('[sn-usage-tracker] Could not find insertion point in keys.ts');
                return injected;
            }
            content = content.slice(0, insertPoint) + entry + content.slice(insertPoint);
            injected.push(key);
        }

        if (injected.length > 0) {
            fs.writeFileSync(keysFilePath, content, 'utf8');
        }

        return injected;
    }
}
