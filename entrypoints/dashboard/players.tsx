import { groupMateIds, ME, type Players, type ShownPlayers } from '@/src/core/sharing/players';

interface PlayerChecklistProps {
  players: Players;
  shown: ShownPlayers;
  onShown: (shown: ShownPlayers) => void;
}

// Whose games the dashboard counts: the user, then each group with its members.
// A group's box ticks or clears all of them.
export function PlayerChecklist({ players, shown, onShown }: PlayerChecklistProps) {
  const setShown = (userIds: (string | null)[], show: boolean) => {
    const next = new Set(shown);
    for (const userId of userIds) {
      if (show) next.add(userId);
      else next.delete(userId);
    }
    onShown(next);
  };
  return (
    <ul className="player-checklist">
      <li>
        <Check label={ME} checked={shown.has(null)} onChange={(show) => setShown([null], show)} />
      </li>
      {players.groups.map((group) => {
        const mateIds = groupMateIds(group, players.myUserId);
        const shownCount = mateIds.filter((userId) => shown.has(userId)).length;
        return (
          <li key={group.id}>
            <Check
              label={group.name}
              checked={mateIds.length > 0 && shownCount === mateIds.length}
              mixed={shownCount > 0 && shownCount < mateIds.length}
              onChange={(show) => setShown(mateIds, show)}
            />
            <ul>
              {mateIds.map((userId) => (
                <li key={userId}>
                  <Check
                    label={players.mates.get(userId) ?? 'Unnamed'}
                    checked={shown.has(userId)}
                    onChange={(show) => setShown([userId], show)}
                  />
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

interface CheckProps {
  label: string;
  checked: boolean;
  // Some of a group's members are ticked, not all.
  mixed?: boolean;
  onChange: (checked: boolean) => void;
}

function Check({ label, checked, mixed = false, onChange }: CheckProps) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        ref={(input) => {
          if (input) input.indeterminate = mixed;
        }}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
