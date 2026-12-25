/* NovaCode 多语言运行示例：C 语言数组统计。 */
#include <stdio.h>

/* 计算数组平均值；空数组返回 0 */
double average(const double *values, int count) {
    if (count <= 0) return 0.0;
    double sum = 0.0;
    for (int i = 0; i < count; i++) {
        sum += values[i];
    }
    return sum / count;
}

int main(void) {
    double samples[] = {12.5, 18.0, 9.5, 27.0, 14.0};
    int count = sizeof(samples) / sizeof(samples[0]);
    printf("样本数量: %d\n", count);
    printf("平均值: %.2f\n", average(samples, count));
    for (int i = 0; i < count; i++) {
        printf("  #%d -> %.1f\n", i + 1, samples[i]);
    }
    return 0;
}
