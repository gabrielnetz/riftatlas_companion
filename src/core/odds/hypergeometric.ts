// Chance that `draws` cards taken at random from `population` cards include none
// of the `successes` among them: C(population - successes, draws) / C(population, draws).
export function chanceOfMissing(population: number, successes: number, draws: number): number {
  let chance = 1;
  for (let drawn = 0; drawn < draws; drawn++) {
    const misses = population - successes - drawn;
    if (misses <= 0) return 0;
    chance *= misses / (population - drawn);
  }
  return chance;
}
