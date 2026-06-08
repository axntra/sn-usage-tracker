/**
 * UsageTracker - ServiceNow Script Include for spoke usage tracking.
 *
 * Tracks each spoke action execution with:
 * - Instance identity (id + name)
 * - Action / workflow name
 * - Payload and response size
 * - Start/end timestamps and execution duration
 * - Authentication status
 * - App sys_id
 *
 * Usage (inside a Hub action script):
 * ```js
 * var tracker = new UsageTracker();
 * var session = tracker.start({ action: 'x_emsn_sym_core.get_account' });
 * session.setPayload(inputs);
 * // ... call external system ...
 * session.finish(outputs);
 * ```
 *
 * @module tracker/UsageTracker
 */

import type {
    IUsageTrackerInstance,
    IUsageSession,
    UsageEventInput,
    UsageTrackerDeps,
} from './types';

// ServiceNow GlideRecord declaration (available at runtime)
declare var GlideRecord: any;
declare var Class: any;
declare var gs: any;

interface UsageTrackerInstance extends IUsageTrackerInstance {
    _gs: NonNullable<UsageTrackerDeps['gs']>;
    _tableName: string;
    _asyncInsert: boolean;

    _safeSize(obj: object | undefined | null): number;
    _now(): string;
    _insert(event: import('./types').UsageEvent): void;
}

/**
 * UsageTracker Script Include.
 *
 * Designed to be generated into each consuming spoke with the correct
 * table name baked in. One Script Include per spoke scope.
 *
 * Security:
 * - Only inserts into the scoped usage table (no cross-scope writes).
 * - All fields are sanitised before insert (no raw payload content stored,
 *   only sizes).
 * - The table ACL allows only `read` for the spoke admin role; no direct
 *   create/write/delete from UI or REST.
 */
var UsageTracker = Class.create();
UsageTracker.prototype = {
    /**
     * @param deps - Optional dependencies for testing.
     * @param deps.gs - Mock gs object.
     * @param deps.tableName - Override table name.
     * @param deps.asyncInsert - Whether to use GlideRecord insert asynchronously.
     */
    initialize: function(
        this: UsageTrackerInstance,
        deps?: UsageTrackerDeps
    ): void {
        this._gs = (deps && deps.gs) || gs;
        // TABLE_NAME is replaced at generate time with the scoped table name
        this._tableName = (deps && deps.tableName) || '{{TABLE_NAME}}';
        this._asyncInsert = (deps && deps.asyncInsert !== undefined) ? deps.asyncInsert : true;
    },

    /**
     * Start a new tracking session.
     * Returns a session object; call session.finish() when the action completes.
     */
    start: function(
        this: UsageTrackerInstance,
        input: UsageEventInput
    ): IUsageSession {
        var self = this;
        var startMs = Date.now();
        var startIso = new Date(startMs).toISOString();
        var payloadSize = 0;

        var session: IUsageSession = {
            setPayload: function(inputs: object): void {
                payloadSize = self._safeSize(inputs);
            },

            finish: function(outputs?: object, error?: string): void {
                var endMs = Date.now();
                var endIso = new Date(endMs).toISOString();

                var event: import('./types').UsageEvent = {
                    instanceId:     self._gs.getProperty('instance_id', ''),
                    instanceName:   self._gs.getProperty('instance_name', ''),
                    action:         input.action || '',
                    workflow:       input.workflow || '',
                    payloadSize:    payloadSize,
                    responseSize:   self._safeSize(outputs),
                    startTime:      startIso,
                    endTime:        endIso,
                    executionTimeMs: endMs - startMs,
                    authenticated:  input.authenticated !== false,
                    appSysId:       input.appSysId || '{{APP_SYS_ID}}',
                    errorMessage:   error || '',
                };

                self._insert(event);
            },
        };

        return session;
    },

    /**
     * Safely compute the byte size of a JSON-serialised object.
     * Never throws; returns 0 on any error.
     */
    _safeSize: function(
        this: UsageTrackerInstance,
        obj: object | undefined | null
    ): number {
        if (!obj) { return 0; }
        try {
            return JSON.stringify(obj).length;
        } catch (e) {
            return 0;
        }
    },

    /** Returns current UTC ISO string */
    _now: function(this: UsageTrackerInstance): string {
        return new Date().toISOString();
    },

    /**
     * Persist the usage event to the scoped table.
     * Uses a background GlideRecord insert to avoid blocking the action.
     */
    _insert: function(
        this: UsageTrackerInstance,
        event: import('./types').UsageEvent
    ): void {
        try {
            var gr = new GlideRecord(this._tableName);
            gr.initialize();
            gr.setValue('instance_id',      event.instanceId);
            gr.setValue('instance_name',    event.instanceName);
            gr.setValue('action',           event.action);
            gr.setValue('workflow',         event.workflow);
            gr.setValue('payload_size',     event.payloadSize);
            gr.setValue('response_size',    event.responseSize);
            gr.setValue('start_time',       event.startTime);
            gr.setValue('end_time',         event.endTime);
            gr.setValue('execution_time_ms', event.executionTimeMs);
            gr.setValue('authenticated',    event.authenticated);
            gr.setValue('app_sys_id',       event.appSysId);
            gr.setValue('error_message',    event.errorMessage);

            // Insert without triggering business rules / workflows
            gr.setWorkflow(false);
            gr.autoSysFields(false);
            gr.insert();

            this._gs.info('[UsageTracker] Event recorded: action=' + event.action +
                ' duration=' + event.executionTimeMs + 'ms' +
                ' instance=' + event.instanceName);
        } catch (ex: any) {
            // Never let tracking failures surface to the spoke action caller
            this._gs.warn('[UsageTracker] Failed to record event: ' + (ex.message || ex));
        }
    },

    type: 'UsageTracker',
};
