// Load independent, critical reads concurrently; release the core list
// before fetching optional statistics. Promise.allSettled isolates failures.
const run=fn=>Promise.resolve().then(fn);
export async function hydrateDashboard({loadCore,critical=[],onPrimaryReady,paint,extras=[]}){
  const primary=await Promise.allSettled([loadCore,...critical].map(run));
  await onPrimaryReady(primary);
  await paint();
  const secondary=await Promise.allSettled(extras.map(run));
  return {primary,secondary};
}
