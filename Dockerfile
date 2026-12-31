# Creafluxe website on Railway (test.creafluxe.be): PHP 8.3 with Apache.
# Production stays on EasyHost; this image is only for the test site.
FROM php:8.3-apache

# gd makes the sample photos of the materials page small enough (php/materiaal-foto.php).
RUN apt-get update \
 && apt-get install -y --no-install-recommends libjpeg62-turbo-dev libpng-dev libwebp-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp \
 && docker-php-ext-install -j"$(nproc)" gd \
 && rm -rf /var/lib/apt/lists/*

# .htaccess files must work (private/.htaccess blocks the config folder),
# and mod_headers is needed for the noindex header.
# mod_php only works with the prefork MPM; Apache refuses to start with two MPMs.
RUN a2dismod -f mpm_event mpm_worker || true \
 && a2enmod mpm_prefork headers rewrite \
 && sed -ri 's/AllowOverride None/AllowOverride All/' /etc/apache2/apache2.conf \
 && printf 'ServerTokens Prod\nServerSignature Off\n' > /etc/apache2/conf-available/zz-quiet.conf \
 && a2enconf zz-quiet

COPY docker/noindex.conf /etc/apache2/conf-available/noindex.conf
COPY docker/start.sh /usr/local/bin/start.sh
RUN chmod +x /usr/local/bin/start.sh

COPY . /var/www/html/
RUN rm -rf /var/www/html/docker /var/www/html/Dockerfile \
 && chown -R www-data:www-data /var/www/html

CMD ["/usr/local/bin/start.sh"]
