// The choices on the sharing screen, for one other member. The wording must stay truthful to
// the server's rules (backend/src/visibility and the envelope list):
//  - spending keeps the level it had when it was added, so a change is for later spending;
//  - FULL also shows the names and limits of personal budgets, and that part follows the
//    current setting: visible at once, hidden again when it is lowered;
//  - owners and earners always see totals, so NONE is not offered for them.
const NONE = {
  level: 'NONE',
  label: 'Nothing',
  description: 'They can’t see your personal spending',
};
const TOTAL = {
  level: 'TOTAL',
  label: 'Total only',
  description: 'How much you spent, but not on what',
};
const FULL = {
  level: 'FULL',
  label: 'Full details',
  description: 'Each expense you add, and your personal budgets and their limits',
};

const isEarner = (role) => role === 'OWNER' || role === 'EARNER';

export function sharingOptions(role) {
  return isEarner(role) ? [TOTAL, FULL] : [NONE, TOTAL, FULL];
}

// One row per other member, from the server's sharing overview. `level` is what that person
// actually gets now, whether chosen for them or a default.
export function buildSharingRows(overview) {
  return overview.members.map((member) => ({
    membershipId: member.membershipId,
    name: member.name,
    role: member.role,
    level: member.effective,
  }));
}
