// Where a note was taken. Its game is found later by room code and time, and
// its replay frame by sequence. All fields are null outside a game.
export interface GameMoment {
  roomCode: string | null;
  phase: string | null;
  turnNumber: number | null;
  sequence: number | null;
}

export interface GameNote extends GameMoment {
  id?: number;
  // Free text such as "misplay", used to group notes later.
  label: string | null;
  text: string;
  createdAt: number;
}
