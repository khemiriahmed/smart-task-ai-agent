FROM php:8.2-cli

RUN apt-get update && apt-get install -y \
    git unzip libzip-dev libpng-dev libonig-dev libxml2-dev default-mysql-client \
    && docker-php-ext-install pdo_mysql mbstring zip exif pcntl bcmath \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2.7 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html

COPY composer.json composer.lock ./
RUN composer install --no-interaction --prefer-dist --no-scripts --no-autoloader

COPY . .
RUN composer dump-autoload --optimize && chmod -R 775 storage bootstrap/cache

EXPOSE 8000

CMD ["sh", "-c", "[ -f .env ] || cp .env.example .env; if [ -z \"$APP_KEY\" ]; then APP_KEY=$(php artisan key:generate --show); export APP_KEY; fi; until mysqladmin ping -h \"$DB_HOST\" -P \"$DB_PORT\" -u \"$DB_USERNAME\" -p\"$DB_PASSWORD\" --silent; do echo 'Waiting for MySQL...'; sleep 2; done; php artisan migrate --force --no-interaction; php artisan serve --host=0.0.0.0 --port=8000"]
