/** True in the view-only snapshot build (npm run build:artifact): no server, saved data, hash routes. */
export const SNAPSHOT = import.meta.env.MODE === 'artifact';

/** Path to a file in public/, correct for both the normal site and the snapshot. */
export const asset = (p) => import.meta.env.BASE_URL + p.replace(/^\//, '');
