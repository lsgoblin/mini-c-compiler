int n;
int sum = 0;
read(n);
while (n > 0) {
    if (n > 2) {
        sum = sum + n;
    }
    n = n - 1;
}
write(sum);
