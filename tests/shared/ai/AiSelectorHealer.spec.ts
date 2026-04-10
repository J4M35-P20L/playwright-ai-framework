import { test, expect } from '@playwright/test';

test.describe('AiSelectorHealer', () => {
  test.describe('cleanDom', () => {
    test('strips script tags from HTML', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const html = '<div><script>alert("x")</script><button>Click</button></div>';
      const cleaned = healer.cleanDom(html);

      expect(cleaned).not.toContain('<script>');
      expect(cleaned).toContain('<button>Click</button>');
    });

    test('strips style tags from HTML', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const html = '<div><style>.x{color:red}</style><button>Click</button></div>';
      const cleaned = healer.cleanDom(html);

      expect(cleaned).not.toContain('<style>');
      expect(cleaned).toContain('<button>Click</button>');
    });

    test('strips inline SVG from HTML', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const html = '<div><svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg><button>Click</button></div>';
      const cleaned = healer.cleanDom(html);

      expect(cleaned).not.toContain('<svg');
      expect(cleaned).toContain('<button>Click</button>');
    });

    test('truncates to maxLength', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const html = 'a'.repeat(100000);
      const cleaned = healer.cleanDom(html, 50000);

      expect(cleaned.length).toBeLessThanOrEqual(50000);
    });
  });

  test.describe('buildWebPrompt', () => {
    test('includes element name, failed selectors, and DOM', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const prompt = healer.buildWebPrompt(
        'signIn',
        ['text=SIGN IN', '[data-testid="sign-in"]'],
        '<html><body><button>Sign In</button></body></html>'
      );

      expect(prompt).toContain('signIn');
      expect(prompt).toContain('text=SIGN IN');
      expect(prompt).toContain('[data-testid="sign-in"]');
      expect(prompt).toContain('<button>Sign In</button>');
    });
  });

  test.describe('buildDesktopPrompt', () => {
    test('includes element name, failed locators, and UI tree', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const prompt = healer.buildDesktopPrompt(
        'usernameInput',
        { primary: 'XPath=(//Edit)[2]', fallbacks: ['Name=lblError'], description: 'Username input' },
        '<Window Name="DemoApp"><Edit AutomationId="txtUsername"/></Window>'
      );

      expect(prompt).toContain('usernameInput');
      expect(prompt).toContain('XPath=(//Edit)[2]');
      expect(prompt).toContain('Name=lblError');
      expect(prompt).toContain('Username input');
      expect(prompt).toContain('txtUsername');
    });
  });

  test.describe('parseHealResponse', () => {
    test('parses valid JSON response', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const response = '{"selector": "[data-testid=\\"login\\"]", "confidence": 85, "reasoning": "Found matching element"}';
      const result = healer.parseHealResponse(response);

      expect(result).not.toBeNull();
      expect(result!.selector).toBe('[data-testid="login"]');
      expect(result!.confidence).toBe(85);
    });

    test('returns null for malformed JSON', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const result = healer.parseHealResponse('not json');
      expect(result).toBeNull();
    });

    test('returns null when confidence below threshold', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const response = '{"selector": "button", "confidence": 30, "reasoning": "Guessing"}';
      const result = healer.parseHealResponse(response, 70);

      expect(result).toBeNull();
    });

    test('returns null when selector is empty', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const response = '{"selector": "", "confidence": 90, "reasoning": "Empty"}';
      const result = healer.parseHealResponse(response);

      expect(result).toBeNull();
    });

    test('extracts JSON from markdown code fences', () => {
      const { AiSelectorHealer } = require('../../../shared/services/ai/AiSelectorHealer');
      const healer = new AiSelectorHealer();

      const response = '```json\n{"selector": "button.login", "confidence": 80, "reasoning": "Found it"}\n```';
      const result = healer.parseHealResponse(response);

      expect(result).not.toBeNull();
      expect(result!.selector).toBe('button.login');
    });
  });
});
