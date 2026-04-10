export interface DesktopLocator {
  primary: string;
  fallbacks?: string[];
  description?: string;
}

function loc(primary: string, fallbacks?: string[], description?: string): DesktopLocator {
  return { primary, fallbacks, description };
}

export const LoginLocators = {
  usernameInput: loc('XPath=(//Edit)[2]', ['Name=lblError'], 'Username input field'),
  loginButton: loc('AutomationId=btnNext', ['Name=Login'], 'Login button'),
} as const;
