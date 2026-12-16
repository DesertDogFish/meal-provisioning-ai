async function load(): Promise<number> {
  return 1;
}

export async function allowed(): Promise<void> {
  await load();
}
