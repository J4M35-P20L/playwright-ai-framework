@todomvc @smoke
Feature: Delete Todo Items
  As a user
  I want to remove todo items from my list
  So that I can keep my list clean

  Scenario: Delete a single todo item
    Given I am on the TodoMVC app
    And I add a todo "Buy groceries"
    And I add a todo "Clean the house"
    When I delete todo item 1
    Then I should see 1 todo item

  Scenario: Clear completed items
    Given I am on the TodoMVC app
    And I add a todo "Buy groceries"
    And I add a todo "Clean the house"
    And I toggle todo item 1
    When I clear completed todos
    Then I should see 1 todo item
    And the todo "Clean the house" should be visible
