# ExamFlex API: working rules

NestJS 11 + TypeScript + MongoDB (Mongoose) backend for ExamFlex, serving the student app and the admin console (`../examflex-admin`). It is a **stable, production system: the top priority is zero regressions.** See [README.md](README.md) for the stack and setup, [docs/](docs/) for deeper design docs, and [.github/copilot-instructions.md](.github/copilot-instructions.md) for the long-form coding standards (this file is the short, enforceable version; where they differ, follow the stricter rule).

## Priorities (in order)

1. Do not break existing endpoints, response shapes, status codes, DB data or other clients (admin console and student app).
2. Correctness, security and data integrity.
3. Tests for everything you add or change.
4. Consistency with the surrounding code.

## Change discipline (zero regressions)

- Read the controller, service, DTO, schema and existing spec before editing. Match what is there.
- Make the smallest change that solves the task. No drive-by refactors, renames, reformatting or dependency changes unless asked.
- **Backwards compatible by default.** New query params, body fields and response fields must be optional and additive. Existing callers sending nothing new must see identical behaviour. Don't rename or remove fields, change types, change status codes, or change error shapes without an explicit decision.
- When adding a parameter to a service method, append it at the end of the argument list (or use an options object) so existing positional callers keep working. Update every caller and spec.
- Before changing a shared service, DTO, schema or helper, grep for all usages and confirm each still behaves the same. Remember the admin console and student app consume these endpoints.
- **Database changes:** no schema change that makes existing documents invalid. New fields are optional with safe defaults. Migrations/backfills go under `scripts/` and need explicit approval. Never run destructive scripts or touch real data. Add indexes deliberately and say so.
- Don't change live runtime contracts (`INSTANCE_ID`, Redis key prefixes, cookies, invoice series, env var names) as part of unrelated work.
- Never remove or weaken an existing test to make a change pass. If an existing test must change, explain why in your reply.
- If you are unsure whether something is used elsewhere, search for it. Don't guess.

## TypeScript

- **No `any`**: not in annotations, `as any`, `<any>`, or `@ts-ignore`. (The repo config does not enforce this, so you must.) Use `FilterQuery<T>`, DTO types, interfaces, generics, `unknown` plus narrowing, `Record<K, V>` and utility types.
- Explicit types on function parameters and return values. Use `Types.ObjectId` / `string` correctly; validate with `Types.ObjectId.isValid` before constructing.
- Don't rely on loose compiler flags (`strictNullChecks` and `noImplicitAny` are off in `tsconfig.json`). Write code as if they were on: handle `null` / `undefined` explicitly.
- Don't silence errors with casts; fix the type.
- Existing code and specs may contain `any`. Don't spread it, and don't mass-fix it unprompted.

## NestJS conventions

- Keep layers separate: controllers parse and validate input and shape the response; services hold business logic; schemas define persistence. No Mongoose calls in controllers.
- **Validate all input with DTOs** (`class-validator` / `class-transformer`): `@IsMongoId`, `@IsOptional`, size limits (`@ArrayMaxSize`, `@MaxLength`), `@ArrayUnique` where relevant. Query params that are IDs must be validated before use (`BadRequestException` on invalid IDs, as existing services do).
- **Auth:** protect routes with `JwtAuthGuard`, and add `RolesGuard` + `@Roles(UserRole.ADMIN)` for admin-only operations. Never expose answer keys, other users' data or admin data on student routes. New endpoints are secure by default.
- Responses follow the existing envelope (`{ message, data, pagination? }`). Use `PaginationMetaDto` for lists, with page/limit clamped as existing services do.
- Errors: throw Nest's HTTP exceptions with clear messages; don't leak stack traces, internals or Mongo errors. Keep error shapes consistent with neighbours.
- **Swagger:** document every new or changed endpoint, query param and DTO field (`@ApiOperation`, `@ApiQuery`, `@ApiProperty` / `@ApiPropertyOptional`).
- **Mongo queries:** escape user input used in regex (`escapeRegex`), always apply the soft-delete / visibility filters existing queries use, use `.lean()` / `.select()` / indexes for list endpoints, and never build queries from unvalidated objects (prevents operator injection).
- Naming: new identifiers, docs and fixtures use ExamFlex / `examflex`. No new `EzPrep` / `ezprep` names. Existing legacy names and runtime contracts stay as they are.

## Testing (required, aim for maximum coverage)

Every change that touches behaviour ships with tests in the same change. This applies to features, bug fixes and refactors alike. The repo enforces an 80% global coverage gate, but **for your own changes the target is 100% of the lines and branches you add or modify.**

- Specs live next to the code (`foo.service.ts` → `foo.service.spec.ts`; DTOs get `*.dto.spec.ts`). Extend the existing spec before creating a new one.
- Cover for all new or changed code: the happy path; every branch; validation failures (invalid ID, wrong type, over the size limit, duplicates); empty / missing optional input; "not found" and "not authorised" paths; error propagation; and that the exact arguments reach the model / downstream service (assert the Mongo query or pipeline, not just the result).
- For a new optional parameter, test both **present** and **absent** (absent must behave exactly as before), including controller → service argument passing.
- For DTOs, test with `plainToInstance` + `validate` (valid and invalid cases).
- For bug fixes, first write a test that fails without the fix.
- Unit tests mock models and external services (Mongo, Redis, S3, Razorpay, MSG91, Mathpix, DeepSeek). No real network or database. Tests must be deterministic and independent of order.
- No `any` in new tests where practical. Prefer typed mocks, `jest.Mocked<T>`, or a narrow `as unknown as T` on the smallest expression. (Existing specs use `any` mock models; follow their structure but keep new code typed.)
- Don't test private implementation details. Test behaviour through the public method.
- Use the existing e2e setup (`test/`) only for cross-module flows; unit specs are the default.

## Verification (run only what the change needs)

Don't run the whole pipeline on every task; the maintainer runs lint, the full test suite and the build before releasing. Run the checks that match your change, and report honestly what you ran and what you didn't:

- `npx tsc --noEmit -p tsconfig.json`: after any TypeScript change.
- `npx jest <paths>`: the specs for the modules you touched (and direct dependants).
- `npx jest --coverage --collectCoverageFrom=<files> <paths>`: to confirm coverage of the files you changed (not whole-repo coverage unless asked).
- `npx prettier --check <files>` (or `--write` on files you edited) to match formatting. Don't run `npm run lint` as-is, because it uses `--fix` and can rewrite unrelated files; lint specific files with `npx eslint <paths>` instead.
- Skip `npm run build`, `test:all` and e2e unless asked, or unless you changed shared infrastructure (app module, config, guards, common utilities, schemas used across modules). In that case run the full `npm test`.

If you could not run something, or a test fails, say so plainly with the output. Never claim something works without having verified it.

## Security and data

- Never commit secrets, `.env*`, keys or tokens, and never print them. Use env/config, not literals.
- Don't log personal data (phone numbers, emails, OTPs, tokens, payment details).
- Payments, entitlements, invoices and accounting are money-handling code: change them only when asked, keep them idempotent, and add tests for every branch.
- Never run seed/migration/backfill scripts or write to any real database or external service without explicit approval.

## Git

- Don't commit, push, or open PRs unless asked. Never force-push or rewrite history.
- Keep changes scoped to the request; mention anything out of scope that you noticed instead of fixing it silently.
