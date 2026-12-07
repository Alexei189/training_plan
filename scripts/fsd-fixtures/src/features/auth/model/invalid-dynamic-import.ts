export async function load() {
  const mod = await import('@/widgets/header');

  return mod;
}