@todomvc @regression
Feature: Filter Todo Items
  As a user
  I want to filter my todo list
  So that I can focus on active or completed items

  Background:
    Given I am on the TodoMVC app
    And I add a todo "Buy groceries"
    And I add a todo "Clean the house"
    And I add a todo "Walk the dog"
    And I toggle todo item 1

  Scenario: Filter by Active
    When I filter by "Active"
    Then I should see 2 todo items

  Scenario: Filter by Completed
    When I filter by "Completed"
    Then I should see 1 todo item

  Scenario: Filter by All
    When I filter by "All"
    Then I should see 3 todo items
