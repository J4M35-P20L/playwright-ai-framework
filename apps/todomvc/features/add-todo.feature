@todomvc @smoke
Feature: Add Todo Items
  As a user
  I want to add todo items to my list
  So that I can track things I need to do

  @critical
  Scenario: Add a single todo item
    Given I am on the TodoMVC app
    When I add a todo "Buy groceries"
    Then I should see 1 todo item
    And the todo "Buy groceries" should be visible

  Scenario: Add multiple todo items
    Given I am on the TodoMVC app
    When I add a todo "Buy groceries"
    And I add a todo "Clean the house"
    And I add a todo "Walk the dog"
    Then I should see 3 todo items

  Scenario: Add a todo with special characters
    Given I am on the TodoMVC app
    When I add a todo "Fix bug #42 — it's urgent!"
    Then I should see 1 todo item
    And the todo "Fix bug #42 — it's urgent!" should be visible
