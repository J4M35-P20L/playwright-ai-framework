/**
 * TodoMVC Flow
 *
 * High-level reusable flows for common TodoMVC operations.
 */

import { TodoPage } from '../pages';

export class TodoFlow {
  constructor(private todoPage: TodoPage) {}

  /** Add multiple todos at once */
  async addMultipleTodos(items: string[]): Promise<void> {
    for (const item of items) {
      await this.todoPage.addTodo(item);
    }
  }

  /** Add todos and mark specific ones as complete */
  async addAndComplete(items: string[], completeIndices: number[]): Promise<void> {
    await this.addMultipleTodos(items);
    for (const index of completeIndices) {
      await this.todoPage.toggleTodo(index);
    }
  }
}
