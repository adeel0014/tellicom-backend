#!/bin/bash

# Zip lambda functions for deployment
echo ""
echo "**** Removing old zip files if any **** "

rm -rf *.zip
sleep 3

cd social-media-function/ || exit
zip -r omniDesktopSocialMediaLambdas.zip lambda/
mv omniDesktopSocialMediaLambdas.zip ../
cd ..

echo ""
echo "**** Preparing Layer Zip ****"

sleep 3
# Prepare Layer Zip
cd lambda-layer/layers/socialmedia/nodejs/node_modules/socialmedia/ || exit
rm -rf node_modules/ package-lock.json
npm install --force
cd ../../../
zip -r omniDesktopSocialMediaLambdaLayer.zip nodejs/
mv  omniDesktopSocialMediaLambdaLayer.zip ../../../

echo ""
echo "**** Done ****"