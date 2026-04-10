# Playwright AI Framework

An AI-enhanced test automation framework built on Playwright and Cucumber BDD. Features 25 AI modules across 7 capability phases that make your tests smarter, not just faster.

## AI Capabilities

| Phase | Capability | Modules | What It Does |
|-------|-----------|---------|-------------|
| 1 | Smart Test Intelligence | TestPrioritizer, TestResultAnalyzer | Analyzes git diff to determine which tests to run; AI-powered failure analysis |
| 2A | Self-Healing Tests | AiSelectorHealer, SelectorPatcher, HealingRecord, SelfHealingLocator | When selectors break, AI finds replacements and optionally patches source files |
| 2B | Intelligent Test Data | AiDataPoolGenerator, DataPoolLoader, ScenarioDataMatcher, TestDataProvider | AI generates realistic test data pools; scenarios auto-receive matching data |
| 3A | Flakiness Detection | TestRunStore, FlakinessDetector, FlakeAnalyzer, FlakeReporter | Statistical scoring + AI root cause analysis for flaky tests |
| 3B-1 | Multi-Provider AI | AiClientFactory, 5 Provider Adapters | Vendor-agnostic: Bedrock, Claude, OpenAI, Gemini, GitHub Models |
| 3B-2 | NL Step Interpreter | StepCatalogBuilder, NlStepResolver, NlStepCache, NlStepExecutor | Plain English to executable BDD steps with confidence scoring |
| 4 | Visual Regression | ScreenshotCapture, VisualDiffEngine, AiVisualAnalyzer, VisualRegressionRunner | Pixel comparison + AI noise filtering (regression vs. rendering artifacts) |

## Quick Start

```bash
# Clone
git clone https://github.com/YOUR_USERNAME/playwright-ai-framework.git
cd playwright-ai-framework

# Install
npm install
npx playwright install chromium

# Run Playwright tests
npm run test:playwright

# Run Cucumber BDD tests
npm run test:todomvc:smoke

# Run AI unit tests
npm run test:unit

# TypeScript check
npm run typecheck
```

## Architecture

```
playwright-ai-framework/
├── apps/                          # Application-specific code
│   └── todomvc/                   # Sample app (TodoMVC demo)
│       ├── config/                # Selectors, environment config
│       ├── features/              # Gherkin feature files
│       ├── fixtures/              # AI-generated test data pools
│       ├── pages/                 # Page objects (extend BaseWebPage)
│       ├── flows/                 # High-level reusable flows
│       ├── steps/                 # Cucumber step definitions
│       └── support/               # World class, hooks
├── shared/                        # Framework infrastructure
│   ├── types/                     # TypeScript interfaces
│   ├── constants/                 # Timeouts, viewports
│   ├── core/
│   │   ├── drivers/               # Web + Desktop driver adapters
│   │   └── pages/                 # BaseWebPage, BaseDesktopPage
│   ├── utils/                     # Helpers, logging
│   ├── services/
│   │   └── ai/                    # 25 AI modules + 5 providers
│   └── infrastructure/            # Reporting adapters
├── config/cucumber/               # Cucumber configuration
├── scripts/                       # AI CLI tools
└── tests/                         # Playwright specs + unit tests
```

## Adding Your Own App

1. Create `apps/your-app/` with the standard structure (config, features, pages, steps, support)
2. Create a Cucumber config at `config/cucumber/cucumber.your-app.js`
3. Add a Playwright project in `playwright.config.ts`
4. Register entity schemas for AI test data generation:

```typescript
// apps/your-app/config/index.ts
import { registerEntitySchema } from '../../../shared/services/ai/AiDataPoolGenerator';

registerEntitySchema('your-app', {
  users: {
    username: 'string - email address',
    password: 'string - password',
    role: "string - 'admin' | 'user' | 'viewer'",
  },
  // ... more entities
});
```

5. Add npm scripts in `package.json`

## AI Provider Setup

The framework auto-detects available AI providers in priority order:

1. **AWS Bedrock** (uses existing AWS credentials - no API key management)
2. **Anthropic Claude** (direct API)
3. **OpenAI** (GPT-4o)
4. **Google Gemini**
5. **GitHub Models**

Set credentials in `.env`:

```bash
# Option 1: AWS Bedrock (recommended for enterprise)
AWS_ACCESS_KEY_ID=your-key
AWS_SECRET_ACCESS_KEY=your-secret

# Option 2: Anthropic Claude
ANTHROPIC_API_KEY=sk-ant-...

# Option 3: OpenAI
OPENAI_API_KEY=sk-...

# Option 4: Google Gemini
GEMINI_API_KEY=...

# Option 5: GitHub Models
AI_PROVIDER=github-models
GITHUB_TOKEN=ghp_...
```

**No AI credentials?** No problem. Every AI module has a heuristic fallback. The framework works perfectly fine without AI — AI enhances, it doesn't gatekeep.

## AI CLI Commands

```bash
npm run ai:info              # Show active AI provider and model
npm run ai:prioritize        # Smart test prioritization from git diff
npm run ai:analyze           # AI-powered test failure analysis
npm run ai:flaky             # Flakiness detection with root cause analysis
npm run ai:generate-data     # Generate AI test data pools
npm run ai:catalog           # Build NL step catalogs
npm run ai:resolve           # Test NL step resolution
npm run visual:compare       # Visual regression comparison
npm run visual:update        # Update visual baselines
npm run visual:status        # Check visual baseline status
```

## Key Design Principles

- **AI-optional**: Every module works without AI credentials via heuristic fallbacks
- **Vendor-agnostic**: Switch AI providers with one environment variable
- **App-extensible**: Add new apps without modifying framework core
- **Parallel-safe**: All modules designed for concurrent test execution
- **Type-safe**: Full TypeScript with strict mode

## License

MIT
