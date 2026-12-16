export function misused(): void {
  const handler = async (): Promise<void> => {
    await Promise.resolve();
  };
  [1, 2].forEach(handler);
}
