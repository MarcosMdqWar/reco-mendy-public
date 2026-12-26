import { randomMovieIds } from "./random-movies";

let lastId: number | null = null;
export function getRandomMovieId(): number {
  let newId: number;
  do {
    const index = Math.floor(Math.random() * randomMovieIds.length);
    newId = randomMovieIds[index];
  } while (newId === lastId);
  lastId = newId;
  return newId;
}
