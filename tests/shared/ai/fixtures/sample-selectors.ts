export const ButtonSelectors = {
  signIn: ['text=SIGN IN', 'button:has-text("Sign In")', '[data-testid="sign-in"]'],
  save: ['text=Save', 'button:has-text("Save")', '[type="submit"]'],
} as const;
