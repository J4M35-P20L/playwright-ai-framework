/**
 * TodoMVC Selectors
 *
 * CSS selectors for the TodoMVC React application.
 */

export const todoSelectors = {
  /** New todo input field */
  newTodoInput: '.new-todo',

  /** List of todo items */
  todoList: '.todo-list',

  /** Individual todo item */
  todoItem: '.todo-list li',

  /** Todo item label text */
  todoLabel: '.todo-list li label',

  /** Toggle checkbox on a todo item */
  todoToggle: '.todo-list li .toggle',

  /** Destroy (delete) button on a todo item */
  todoDestroy: '.todo-list li .destroy',

  /** Todo count display */
  todoCount: '.todo-count',

  /** Filter links */
  filters: {
    all: '.filters a[href="#/"]',
    active: '.filters a[href="#/active"]',
    completed: '.filters a[href="#/completed"]',
  },

  /** Clear completed button */
  clearCompleted: '.clear-completed',

  /** Toggle all checkbox */
  toggleAll: '.toggle-all',

  /** Main section (visible when todos exist) */
  main: '.main',

  /** Footer section (visible when todos exist) */
  footer: '.footer',
} as const;
