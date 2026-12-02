// The account as the browser keeps it after signing in (sessionStorage /
// localStorage `userData`): everything the pages read, never the password.
// One shape for the login route and for a brand-new account, which is signed
// in the moment it is made (api/auth/signup).

export function sessionUser(user) {
  return {
    id: user.id,
    memberId: user.member_id,
    firstname: user.firstname,
    lastname: user.lastname,
    email: user.email,
    birthdate: user.birthdate,
    life_verse: user.life_verse || null,
    ministry: user.ministry,
    sub_role: user.sub_role || null,
    role: user.role || 'Guest',
    additional_roles: user.additional_roles || [],
    default_dashboard: user.default_dashboard || null,
    status: user.status,
    isActive: user.is_active !== false,
    isGoogleUser: !!user.google_id,
    hasPassword: user.password !== 'GOOGLE_AUTH',
    profile_picture: user.profile_picture || null,
    allowed_event_types: user.allowed_event_types || [],
  };
}
