# The SOMOY API: PHP + Apache with the official MongoDB extension.
# Vercel serves the website and forwards /api/* here (see vercel.json).
FROM php:8.4-apache

RUN apt-get update \
    && apt-get install -y --no-install-recommends libicu-dev libpng-dev libjpeg62-turbo-dev libssl-dev pkg-config \
    && docker-php-ext-configure gd --with-jpeg \
    && docker-php-ext-install -j"$(nproc)" gd intl opcache \
    && pecl install mongodb \
    && docker-php-ext-enable mongodb \
    && rm -rf /var/lib/apt/lists/* /tmp/pear

COPY docker/php.ini /usr/local/etc/php/conf.d/somoy.ini
COPY docker/apache.conf /etc/apache2/sites-available/000-default.conf

# Render (and most hosts) tell the container which port to listen on.
ENV PORT=10000
RUN sed -i 's/^Listen 80$/Listen ${PORT}/' /etc/apache2/ports.conf

COPY backend/ /var/www/backend/
COPY api/index.php /var/www/api/index.php
RUN rm -f /var/www/backend/.env && chown -R www-data:www-data /var/www

EXPOSE 10000
