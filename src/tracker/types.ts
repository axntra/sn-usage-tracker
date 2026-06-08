/**
 * Type definitions for the spoke usage tracking infrastructure.
 *
 * @module tracker/types
 */

// ============================================================
// USAGE EVENT TYPES
// ============================================================

/**
 * Input to begin tracking a single spoke action execution.
 */
export interface UsageEventInput {
    /** The Hub action name being executed (e.g. 'x_emsn_sym_core.get_account') */
    action: string;
    /** Optional: the Flow Designer workflow sys_id or name that triggered the action */
    workflow?: string;
    /** Whether the caller is authenticated (credential-based). Default: true */
    authenticated?: boolean;
    /** The spoke application sys_id (injected at generate-time) */
    appSysId?: string;
}

/**
 * A completed usage event, ready to be persisted.
 */
export interface UsageEvent {
    /** Instance sys_id (gs.getProperty('instance_id')) */
    instanceId: string;
    /** Instance name (gs.getProperty('instance_name')) */
    instanceName: string;
    /** Hub action name */
    action: string;
    /** Flow Designer workflow that invoked the action (if known) */
    workflow: string;
    /** Approximate payload size in bytes (JSON.stringify of inputs) */
    payloadSize: number;
    /** Approximate response size in bytes (JSON.stringify of outputs) */
    responseSize: number;
    /** ISO 8601 start timestamp */
    startTime: string;
    /** ISO 8601 end timestamp */
    endTime: string;
    /** Execution duration in milliseconds */
    executionTimeMs: number;
    /** Whether the caller was authenticated */
    authenticated: boolean;
    /** The spoke app sys_id */
    appSysId: string;
    /** Any error message if the action failed */
    errorMessage: string;
}

// ============================================================
// TRACKER INSTANCE INTERFACE
// ============================================================

/**
 * A started tracking session. Call `finish()` when the action completes.
 */
export interface IUsageSession {
    /**
     * Record the payload size from the action inputs.
     * Call this after you have the inputs object but before calling Symitar.
     */
    setPayload(inputs: object): void;

    /**
     * Complete the tracking session and persist the event.
     * @param outputs - The action outputs object (used to measure response size)
     * @param error   - Optional error message if the action failed
     */
    finish(outputs?: object, error?: string): void;
}

/**
 * Main UsageTracker instance interface.
 */
export interface IUsageTrackerInstance {
    /**
     * Start a new tracking session for a spoke action.
     * Returns a session that must be finished with `session.finish()`.
     */
    start(input: UsageEventInput): IUsageSession;
}

// ============================================================
// DEPENDENCY INJECTION TYPES
// ============================================================

/**
 * Dependencies for UsageTracker (for testing).
 */
export interface UsageTrackerDeps {
    gs?: {
        getProperty(key: string, defaultValue?: string): string;
        info(message: string): void;
        warn(message: string): void;
        error(message: string): void;
    };
    /** Table name to insert usage events into (default: derived from scope) */
    tableName?: string;
    /** Whether to enable async insert (default: true) */
    asyncInsert?: boolean;
}
