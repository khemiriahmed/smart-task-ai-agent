<?php

namespace Tests\Feature;

use App\Models\Task;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TaskApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_create_and_list_tasks(): void
    {
        $user = User::factory()->create();

        $this->withHeader('X-User-Id', (string) $user->id)
            ->postJson('/api/tasks', ['title' => 'Test task', 'priority' => 'high'])
            ->assertCreated()
            ->assertJsonPath('data.title', 'Test task');

        $this->withHeader('X-User-Id', (string) $user->id)
            ->getJson('/api/tasks')
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }

    public function test_user_cannot_update_another_users_task(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $task = Task::create([
            'user_id' => $owner->id,
            'title' => 'Private',
            'priority' => 'medium',
            'status' => 'pending',
        ]);

        $this->withHeader('X-User-Id', (string) $other->id)
            ->patchJson("/api/tasks/{$task->id}/status", ['status' => 'completed'])
            ->assertForbidden();
    }

    public function test_validation_rejects_invalid_status(): void
    {
        $user = User::factory()->create();
        $task = Task::create([
            'user_id' => $user->id,
            'title' => 'Task',
            'priority' => 'medium',
            'status' => 'pending',
        ]);

        $this->withHeader('X-User-Id', (string) $user->id)
            ->patchJson("/api/tasks/{$task->id}/status", ['status' => 'invalid'])
            ->assertUnprocessable();
    }

    public function test_user_cannot_delete_another_users_task(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $task = Task::create([
            'user_id' => $owner->id,
            'title' => 'Private',
            'priority' => 'medium',
            'status' => 'pending',
        ]);

        $this->withHeader('X-User-Id', (string) $other->id)
            ->deleteJson("/api/tasks/{$task->id}")
            ->assertForbidden();

        $this->assertDatabaseHas('tasks', ['id' => $task->id]);
    }

    public function test_user_can_complete_and_delete_own_task(): void
    {
        $user = User::factory()->create();

        $created = $this->withHeader('X-User-Id', (string) $user->id)
            ->postJson('/api/tasks', ['title' => 'To complete', 'priority' => 'low'])
            ->assertCreated()
            ->json('data.id');

        $this->withHeader('X-User-Id', (string) $user->id)
            ->patchJson("/api/tasks/{$created}/status", ['status' => 'completed'])
            ->assertOk()
            ->assertJsonPath('data.status', 'completed');

        $this->withHeader('X-User-Id', (string) $user->id)
            ->deleteJson("/api/tasks/{$created}")
            ->assertNoContent();

        $this->assertDatabaseMissing('tasks', ['id' => $created]);
    }

    public function test_user_can_filter_tasks_by_status_and_priority(): void
    {
        $user = User::factory()->create();
        Task::create(['user_id' => $user->id, 'title' => 'A', 'priority' => 'high', 'status' => 'pending']);
        Task::create(['user_id' => $user->id, 'title' => 'B', 'priority' => 'low', 'status' => 'pending']);
        Task::create(['user_id' => $user->id, 'title' => 'C', 'priority' => 'high', 'status' => 'completed']);

        $this->withHeader('X-User-Id', (string) $user->id)
            ->getJson('/api/tasks?status=pending&priority=high')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'A');
    }
}
