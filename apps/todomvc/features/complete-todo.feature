@todomvc @regression
Feature: Complete Todo Items
  As a user
  I want to mark todo items as complete
  So that I can track my progress

  @critical
  Scenario: Mark a todo as complete
    Given I am on the TodoMVC app
    And I add a todo "Buy groceries"
    When I toggle todo item 1
    Then todo item 1 should be completed

  Scenario: Unmark a completed todo
    Given I am on the TodoMVC app
    And I add a todo "Buy groceries"
    And I toggle todo item 1
    When I toggle todo item 1
    Then todo item 1 should not be completed

  Scenario: Mark all todos as complete
    Given I am on the TodoMVC app
    And I add a todo "Buy groceries"
    And I add a todo "Clean the house"
    And I add a todo "Walk the dog"
    When I toggle all todos
    Then all todos should be completed
