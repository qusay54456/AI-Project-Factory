type FormMessageProps = {
  error?: string;
  message?: string;
};

/** Shows a form error or success message; renders nothing when both are empty. */
export function FormMessage({ error, message }: FormMessageProps) {
  if (error) {
    return (
      <p
        role="alert"
        className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
      >
        {error}
      </p>
    );
  }

  if (message) {
    return (
      <p
        role="status"
        className="rounded-md border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-200"
      >
        {message}
      </p>
    );
  }

  return null;
}
