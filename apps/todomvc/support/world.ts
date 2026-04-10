/**
 * TodoMVC World
 *
 * Cucumber World class for TodoMVC scenarios.
 * Provides browser context, page objects, and test data provider.
 */

import { World, IWorldOptions } from '@cucumber/cucumber';
import { chromium, Browser, BrowserContext, Page } from 'playwright';
import { TodoPage } from '../pages';

export class TodoMvcWorld extends World {
  browser!: Browser;
  context!: BrowserContext;
  page!: Page;
  todoPage!: TodoPage;

  constructor(options: IWorldOptions) {
    super(options);
  }

  /** Initialize browser and page objects */
  async init(): Promise<void> {
    this.browser = await chromium.launch({
      headless: process.env.HEADLESS !== 'false',
    });
    this.context = await this.browser.newContext();
    this.page = await this.context.newPage();
    this.todoPage = new TodoPage(this.page);
  }

  /** Teardown browser */
  async teardown(): Promise<void> {
    if (this.page) await this.page.close().catch(() => {});
    if (this.context) await this.context.close().catch(() => {});
    if (this.browser) await this.browser.close().catch(() => {});
  }
}
