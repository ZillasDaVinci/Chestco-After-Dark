// Firestore failures are not equivalent to empty editorial queues.
export function describeQueueError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code).replace(/^firestore\//, '')
    : '';
  switch (code) {
    case 'permission-denied':
      return 'Firestore denied access to the private research queues. Verify the administrator rules for this database.';
    case 'unauthenticated':
      return 'Firestore could not verify your session. Sign out and sign in again, then refresh the queues.';
    case 'unavailable':
    case 'deadline-exceeded':
      return 'Firestore is temporarily unreachable. Check your connection and refresh the queues.';
    case 'not-found':
      return 'The configured Firestore database is not available. Verify the project and database configuration.';
    default:
      return 'Firestore could not load the private research queues. Refresh to retry.';
  }
}
