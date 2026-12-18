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
}
