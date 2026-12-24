// What the owner is told before each change to a member. The wording must stay truthful to
// what the server deletes and reveals (backend/src/members/service.ts, households/detach.ts).

export function confirmRoleChange(name, role) {
  return role === 'EARNER'
    ? {
        title: `Make ${name} an earner?`,
        message:
          'They’ll be able to see household income, manage shared budgets, and see the total of what each member spends from now on. Any allowance set aside for them is deleted.',
        action: 'Make earner',
      }
    : {
        title: `Make ${name} a spender?`,
        message:
          'The income they entered and the allowances they set for others are deleted. They’ll no longer see household income, or the spending totals they can see now.',
        action: 'Make spender',
      };
}

export function confirmMakeOwner(name) {
  return {
    title: `Make ${name} the owner?`,
    message:
      'They’ll be in charge of invites, roles and removing members. You’ll become an earner, and only they can make you the owner again. Any allowance set aside for them is deleted.',
    action: 'Make owner',
  };
}

export function confirmRemove(name) {
  return {
    title: `Remove ${name}?`,
    message:
      'They lose access to the household. Their past spending stays as anonymous totals, but their personal budgets, income entries, allowances and sharing choices are deleted. This can’t be undone. To come back, they need a new invite and start fresh.',
    action: 'Remove',
  };
}
