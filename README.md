# @axsentra/sn-usage-tracker

> ServiceNow spoke usage tracking — automatically records every Hub action execution with timing, payload sizes, authentication context, and error details.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![npm](https://img.shields.io/badge/package-%40axsentra%2Fsn--usage--tracker-orange)](https://github.com/axntra/sn-usage-tracker)

---

## Overview

`sn-usage-tracker` is a **dev dependency** for ServiceNow Spoke projects built with the [ServiceNow SDK](https://developer.servicenow.com/dev.do). It generates all the ServiceNow metadata required to track spoke action usage — a scoped table, a Script Include, ACLs, and a scheduled sync job — targeting your specific application scope.

```
Hub Action executes
      │
      ▼
UsageTracker.start()        ← begins timer + captures payload size
      │
  [ external SOAP/REST call ]
      │
      ▼
session.finish(outputs)     ← records duration, response size, state
      │
      ▼
x_emsn_{scope}_usage_event  ← persisted in scoped table
      │
      ▼
Scheduled Job (every 5 min) ← batches and ships events to EMS usage API
```

---

## Installation

```bash
npm install --save-dev @axsentra/sn-usage-tracker
```

Or reference directly from GitHub:

```json
"@axsentra/sn-usage-tracker": "github:axntra/sn-usage-tracker"
```

---

## Generating Fluent Files

After installing, run the CLI to generate all ServiceNow metadata for your spoke scope:

```bash
npx sn-usage-tracker generate --scope x_emsn_sym_core --output src/fluent/usage-tracker
```

This creates four fluent SDK files in the output directory:

| File | What it creates |
|------|----------------|
| `usage-table.now.ts` | `x_emsn_{scope}_usage_event` table with all columns |
| `usage-script-include.now.ts` | `UsageTracker` Script Include called from Hub actions |
| `usage-acl.now.ts` | Read-only for spoke admin role; create/write/delete denied for all |
| `usage-scheduled-job.now.ts` | Batch sync job — ships pending events every 5 minutes |

---

## Usage in Hub Actions

Once deployed to your ServiceNow instance, instrument any Hub action script:

```javascript
// Start a tracking session at the top of your action script
var session = new UsageTracker().start('Find By TaxId', inputs);

try {
    var service = new FindByService(inputs.credential_alias);
    var result = service.findByTaxId(inputs.taxid);

    // Finish with outputs on success
    session.finish({ member_numbers: result });

} catch (ex) {
    // Finish with error message on failure
    session.finish(null, ex.message);
}
```

Or use the session-style API for more control:

```javascript
var tracker = new UsageTracker();
var session = tracker.start({ action: 'x_emsn_sym_core.get_account' });

session.setPayload(inputs); // captures payload size before the external call

// ... call external system ...

session.finish(outputs);        // success
session.finish(null, 'error');  // failure
```

---

## Data Model

Each Hub action execution writes one row to `x_emsn_{scope}_usage_event`:

| Column | Type | Description |
|--------|------|-------------|
| `instance_id` | String | `gs.getProperty('instance_id')` |
| `instance_name` | String | `gs.getProperty('instance_name')` |
| `action` | String | Hub action name |
| `workflow` | String | Flow Designer workflow name (if known) |
| `start_time` | DateTime | Execution start |
| `end_time` | DateTime | Execution end |
| `run_time` | Integer | Duration in milliseconds |
| `payload_size` | Integer | Input payload size in bytes |
| `response_size` | Integer | Output response size in bytes |
| `authenticated` | Boolean | Whether caller was credential-authenticated |
| `caller_scope` | String | ServiceNow scope that invoked the action |
| `is_interactive` | Boolean | `gs.isInteractive()` |
| `user_count` | Integer | Active users with the spoke user role |
| `admin_count` | Integer | Active users with the spoke admin role |
| `state` | String | `success` or `error` |
| `error_message` | String | Error details if `state = error` |
| `api_status` | String | `pending`, `success`, or `failure` (sync job state) |
| `app_sys_id` | String | Spoke application sys_id |

---

## Security

- **No raw payload content is ever stored** — only byte sizes (`JSON.stringify(obj).length`)
- **Create / write / delete ACLs are explicitly denied** — events are immutable once written, even for admins
- **Read ACL is restricted** to the spoke admin role (`{scope}.admin`)
- **Tracking failures never surface to the caller** — all insert errors are caught and logged silently

---

## Architecture

```
sn-usage-tracker/
├── src/
│   ├── tracker/
│   │   ├── UsageTracker.ts      # Script Include source (compiled into fluent)
│   │   ├── types.ts             # TypeScript interfaces
│   │   └── index.ts
│   ├── generate/
│   │   ├── FluentGenerator.ts   # Generates the 4 .now.ts fluent files
│   │   └── index.ts
│   ├── cli/
│   │   └── index.ts             # CLI entry point (sn-usage-tracker generate)
│   └── index.ts
├── bin/
│   └── sn-usage-tracker.js      # CLI binary
└── package.json
```

---

## CLI Reference

```
Usage: sn-usage-tracker generate [options]

Options:
  --scope <scope>     ServiceNow application scope (e.g. x_emsn_sym_core)  [required]
  --output <dir>      Output directory for generated fluent files           [required]
  --app-sys-id <id>   Application sys_id (baked into the Script Include)
  -h, --help          Show help
```

---

## Known Limitations

- The scheduled sync job ships events via `gs.info()` (logging) until the EMS usage API endpoint is configured — replace the `TODO` in `usage-scheduled-job.now.ts` with the actual REST call
- PDI instances may not auto-fire scheduled jobs — requires manual trigger or `run_start` update via API

---

## License

MIT © [Axsentra](https://github.com/axntra)
