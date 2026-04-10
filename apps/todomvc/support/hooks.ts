/**
 * TodoMVC Cucumber Hooks
 *
 * Before/After hooks for browser lifecycle management.
 */

import { Before, After, setWorldConstructor } from '@cucumber/cucumber';
import { TodoMvcWorld } from './world';

setWorldConstructor(TodoMvcWorld);

Before(async function (this: TodoMvcWorld) {
  await this.init();
});

After(async function (this: TodoMvcWorld) {
  await this.teardown();
});
