import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * Whether an action failed because the site was updated since this page was
 * opened: the server no longer knows what it asks for, until it is loaded
 * again.
 */
export const isOutdated = (error: unknown): boolean =>
  unstable_isUnrecognizedActionError(error);

export const reload = () => location.reload();
