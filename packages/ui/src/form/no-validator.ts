import type { RJSFSchema, ValidatorType } from '@rjsf/utils'

/**
 * The forms' validator: none. PostgreSQL holds every rule a value must keep — its type, its
 * CHECK, its NOT NULL, its key — and says which was broken when it refuses the statement.
 * The page does not keep a second copy of the rules to drift from the first.
 *
 * This module also stands in for `@rjsf/validator-ajv8` in the build, so the JSON Schema
 * compiler, which writes code with `new Function`, never reaches the page.
 */
export const validator: ValidatorType<unknown, RJSFSchema> = {
  validateFormData: () => ({ errors: [], errorSchema: {} }),
  isValid: () => true,
  rawValidation: () => ({ errors: [] }),
}
export const customizeValidator = () => validator
export default validator
