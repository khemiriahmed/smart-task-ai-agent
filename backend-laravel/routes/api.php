<?php

use App\Http\Controllers\Api\TaskController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', fn (Request $request) => $request->user());

Route::prefix('tasks')->controller(TaskController::class)->group(function () {
    Route::get('/', 'index');
    Route::post('/', 'store');
    Route::get('/{task}', 'show')->whereNumber('task');
    Route::patch('/{task}/status', 'updateStatus')->whereNumber('task');
    Route::delete('/{task}', 'destroy')->whereNumber('task');
});
