import { postgis } from '@electric-sql/pglite-postgis'

/**
 * The PGlite extensions the dev mode loads for the campaigns, beside the platform's own:
 * PostGIS, which `apply/places.sql` creates. The published site never carries this module;
 * a server has PostGIS of its own.
 */
export const extensions = { postgis }
