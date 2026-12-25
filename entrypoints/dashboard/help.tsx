// A button that opens how the companion works, from playing on RiftAtlas to sharing with friends.
export function HelpButton() {
  return (
    <>
      <button type="button" className="help-button" popoverTarget="help">
        Help
      </button>
      <div id="help" popover="auto" className="help">
        <header className="panel-header">
          <h2>How it works</h2>
          <button type="button" className="icon-button" popoverTarget="help" popoverTargetAction="hide" aria-label="Close">
            ×
          </button>
        </header>
        <section>
          <h3>Getting started</h3>
          <ul>
            <li>
              Log in to RiftAtlas (play.riftatlas.com) as usual. The companion uses that login to read replays of your own
              games and never sees your password.
            </li>
            <li>Click the companion's icon in Chrome's toolbar to open the side panel beside the RiftAtlas tab.</li>
            <li>
              Replays sync every 10 minutes while a RiftAtlas tab is open, or at once with Sync replays in the side panel.
              Each is also saved in your Downloads folder, under riftbound-companion.
            </li>
          </ul>
        </section>
        <section>
          <h3>During a game</h3>
          <ul>
            <li>
              <strong>My deck</strong>: the cards left in your deck. Click cards to group them and see the chance of
              drawing one in the next draws.
            </li>
            <li>
              <strong>Their deck</strong>: the opponent's likely list, the average of their legend's top tournament lists
              on RiftTools, or one list you pick. Each card shows the chance it is in their hand; remove the cards you know
              they don't play.
            </li>
            <li>
              <strong>Reactions</strong>: what they can play on your turn, with the cards they can't afford dimmed.
            </li>
            <li>
              <strong>Notes</strong>: press Alt+Shift+N on the RiftAtlas tab to note the current moment. Notes show with
              their game here, and in the side panel when you watch its replay.
            </li>
          </ul>
        </section>
        <section>
          <h3>The dashboard</h3>
          <ul>
            <li>
              <strong>Filters</strong> on the left keep games by period, format, game, turn order and label. Showing says
              which games count.
            </li>
            <li>
              <strong>Matchups</strong>: your lists against each opponent legend. Click a list or its total to select its
              games, or a cell for one matchup; click more to add, again to remove. Every section below follows the
              selection.
            </li>
            <li>
              <strong>Lists</strong>: each version of a deck gets a row. Hover its name to see the deck; rename it, or label
              versions to compare them together with Rows by label.
            </li>
            <li>
              <strong>Cards and mulligans</strong>: each card's win rate when in the opening hand, drawn, not seen,
              mulliganed or kept, and by the turn it was played. Click a column to sort.
            </li>
            <li>
              <strong>Battlefields</strong>, <strong>Sideboarding</strong> and <strong>Notes</strong> cover the shown
              games.
            </li>
            <li>
              <strong>Sessions</strong> list every match: label the opponent's deck and the match, open the replay on
              RiftAtlas, or delete it.
            </li>
          </ul>
        </section>
        <section>
          <h3>Sign in and share</h3>
          <ul>
            <li>Sharing is optional. Open Friends on the page's right edge and sign in with Discord.</li>
            <li>
              Create a group and send its invite code to your friends. To join a friend's group, enter their code under
              Invite code.
            </li>
            <li>
              Once signed in, your replays, notes, list names and labels upload, and your group's come down. Only you and
              your groups' members see them.
            </li>
            <li>Under Data in the sidebar, tick whose games count: yours, a whole group or single friends.</li>
          </ul>
        </section>
        <section>
          <h3>Your data</h3>
          <ul>
            <li>Your games stay in this browser unless you sign in to share.</li>
            <li>Removing the extension deletes the games it stores; the files in Downloads stay.</li>
            <li>After the extension updates, reload any open RiftAtlas tab.</li>
          </ul>
        </section>
      </div>
    </>
  );
}
