import { toRupees } from './householdDataMapping';

// Turns the server's members and allowances (paise) into one row per spender for the
// allowance screen (rupees). An earner can only change their own allowance, but sees what
// other earners set aside too, so two earners don't both give without knowing.
export function buildAllowanceRows({ members, allowances }) {
  return members
    .filter((member) => member.role === 'SPENDER')
    .map((member) => {
      const theirs = allowances.filter((a) => a.toId === member.membershipId);
      const mine = theirs.find((a) => a.mine);
      return {
        membershipId: member.membershipId,
        name: member.name,
        mine: mine ? toRupees(mine.amount) : null,
        others: theirs
          .filter((a) => !a.mine)
          .map((a) => ({ fromId: a.fromId, from: a.from, amount: toRupees(a.amount) })),
      };
    });
}
